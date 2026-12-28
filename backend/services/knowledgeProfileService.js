import supabaseAdmin from '../lib/supabaseAdmin.js';
import { activeClassesQuery } from './activeRecords.js';
import { loadEvents } from '../evidence/index.js';
import { buildSessions, conceptState } from './evidence/evidenceMath.js';
import { fetchAllPaginated, chunkArray, IN_BATCH_SIZE } from './insightsService.js';

function fail(context, error) {
  console.error(`[knowledgeProfileService.${context}] DB error:`, error?.message || error);
  const err = new Error(`Knowledge profile query failed in ${context}.`);
  err.statusCode = 500;
  err.publicMessage = 'Unable to load the knowledge profile right now. Please try again.';
  return err;
}

async function loadConceptsAndEdges() {
  const concepts = await fetchAllPaginated((_b, from, to) => supabaseAdmin.from('concepts')
    .select('id, name, subject').order('id', { ascending: true }).range(from, to), { context: 'knowledgeProfile.concepts' });
  const ids = concepts.map((c) => c.id);
  const edges = ids.length ? await fetchAllPaginated((batch, from, to) => supabaseAdmin.from('concept_prerequisites')
    .select('concept_id, prerequisite_id').in('concept_id', batch).order('concept_id', { ascending: true }).range(from, to),
  { batches: chunkArray(ids, IN_BATCH_SIZE), context: 'knowledgeProfile.prerequisites' }) : [];
  const byId = new Map(concepts.map((c) => [c.id, c]));
  const prereqById = new Map();
  for (const edge of edges) {
    if (!byId.has(edge.prerequisite_id)) {
      const { data, error } = await supabaseAdmin.from('concepts').select('id, name, subject').eq('id', edge.prerequisite_id).maybeSingle();
      if (error) throw fail('prerequisiteConcept', error);
      if (data) byId.set(data.id, data);
    }
    if (!prereqById.has(edge.concept_id)) prereqById.set(edge.concept_id, []);
    if (byId.has(edge.prerequisite_id)) prereqById.get(edge.concept_id).push(edge.prerequisite_id);
  }
  return { concepts, byId, prereqById };
}

function transitivePrerequisites(conceptId, byId, prereqById, states) {
  const result = new Map();
  const walk = (id, depth, path) => {
    if (depth > 3) return;
    for (const preId of prereqById.get(id) || []) {
      if (path.has(preId)) continue;
      const state = states.get(preId);
      if (state && ['gap', 'developing'].includes(state.level)) {
        const prior = result.get(preId);
        if (!prior || depth < prior.depth) result.set(preId, { concept_id: preId, name: byId.get(preId)?.name ?? null, level: state.level, depth });
      }
      walk(preId, depth + 1, new Set([...path, preId]));
    }
  };
  walk(conceptId, 1, new Set([conceptId]));
  return [...result.values()].sort((a, b) => a.depth - b.depth || String(a.name).localeCompare(String(b.name)));
}

function prerequisiteTree(conceptId, byId, prereqById, states, depth = 1, path = new Set()) {
  if (depth > 3) return [];
  return (prereqById.get(conceptId) || []).filter((id) => byId.has(id) && !path.has(id)).map((id) => ({
    concept_id: id, name: byId.get(id).name, subject: byId.get(id).subject,
    level: states.get(id)?.level ?? 'not_enough_data',
    prerequisites: prerequisiteTree(id, byId, prereqById, states, depth + 1, new Set([...path, conceptId, id])),
  }));
}

async function buildProfile(studentId, { classId = null, teacher = false } = {}) {
  if (classId) {
    const { data: activeClass, error } = await activeClassesQuery('id').eq('id', classId).maybeSingle();
    if (error) throw fail('class', error);
    if (!activeClass) return null;
    const { data: enrollment, error: enrollmentError } = await supabaseAdmin.from('class_enrollments').select('id')
      .eq('class_id', classId).eq('student_id', studentId).maybeSingle();
    if (enrollmentError) throw fail('enrollment', enrollmentError);
    if (!enrollment) return null;
  }
  const scope = classId ? { classId } : {};
  const [events, graph] = await Promise.all([
    loadEvents({ studentIds: [studentId], scope, sources: teacher ? ['quiz', 'diagnostic'] : ['quiz', 'diagnostic', 'practice'] }),
    loadConceptsAndEdges(),
  ]);
  const sessions = buildSessions(events.filter((e) => e.student_id === studentId));
  const byConcept = new Map();
  for (const session of sessions) {
    if (!byConcept.has(session.concept_id)) byConcept.set(session.concept_id, []);
    byConcept.get(session.concept_id).push(session);
  }
  const states = new Map();
  for (const concept of graph.concepts) states.set(concept.id, conceptState(byConcept.get(concept.id) || []));
  const concepts = graph.concepts.map((c) => {
    const state = states.get(c.id);
    const row = { concept_id: c.id, name: c.name, subject: c.subject, level: state.level, score: state.level === 'not_enough_data' ? null : state.score,
      confidence: state.confidence, answers: state.answers, last_at: state.last_at,
      may_stem_from: state.level === 'gap' ? transitivePrerequisites(c.id, graph.byId, graph.prereqById, states) : [] };
    if (teacher && state.level === 'gap') {
      row.root_gaps = [...new Set(events.filter((e) => e.student_id === studentId && e.concept_id === c.id && typeof e.root_gap === 'string' && e.root_gap.trim())
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).map((e) => e.root_gap.trim()))].slice(0, 3);
      row.prerequisites = prerequisiteTree(c.id, graph.byId, graph.prereqById, states);
    }
    return row;
  });
  const grouped = {};
  const notEnoughData = [];
  for (const concept of concepts) {
    if (concept.level === 'not_enough_data') notEnoughData.push(concept);
    else (grouped[concept.subject || 'Uncategorised'] ||= []).push(concept);
  }
  return { student_id: studentId, by_subject: grouped, not_enough_data: notEnoughData };
}

export const getStudentProfile = (studentId) => buildProfile(studentId);
export const getClassStudentProfile = (classId, studentId) => buildProfile(studentId, { classId, teacher: true });
