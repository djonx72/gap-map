import supabaseAdmin from '../lib/supabaseAdmin.js';
import { loadEvents } from '../evidence/index.js';
import { buildSessions, measurementSeries, gapOutcome, weeklyClassSeries, closedInWindow, trendingDown } from './evidence/evidenceMath.js';
import { fetchAllPaginated, chunkArray, IN_BATCH_SIZE } from './insightsService.js';
import { activeClassesQuery } from './activeRecords.js';
import { MIN_MEASUREMENTS } from '../config/engineConstants.js';

const addMeasurements = (sessions, conceptId) => {
  const series = measurementSeries(sessions, conceptId);
  return { series, enough_data: series.length >= MIN_MEASUREMENTS, outcome: gapOutcome(series) };
};

export async function getStudentTrajectory(studentId, { classId = null, conceptId = null, teacher = false, quizId = null, attemptMode = 'all' } = {}) {
  if (classId) {
    const { data: enrollment, error } = await supabaseAdmin.from('class_enrollments').select('id').eq('class_id', classId).eq('student_id', studentId).maybeSingle();
    if (error) throw error;
    if (!enrollment) return null;
  }
  const events = await loadEvents({ studentIds: [studentId], scope: classId ? { classId } : {},
    sources: teacher ? ['quiz', 'diagnostic'] : ['quiz', 'diagnostic', 'practice'], quizId, attemptMode });
  const sessions = buildSessions(events.filter((e) => e.student_id === studentId));
  const ids = [...new Set(sessions.map((s) => s.concept_id))];
  const concepts = ids.length ? await fetchAllPaginated((batch, from, to) => supabaseAdmin.from('concepts').select('id, name, subject').in('id', batch).order('id').range(from, to), { batches: chunkArray(ids, IN_BATCH_SIZE), context: 'trajectory.concepts' }) : [];
  const selected = conceptId ? concepts.filter((c) => c.id === conceptId) : concepts.sort((a, b) => (sessions.filter((s) => s.concept_id === b.id).length - sessions.filter((s) => s.concept_id === a.id).length) || a.name.localeCompare(b.name)).slice(0, 5);
  const conceptsOut = selected.map((c) => ({ concept_id: c.id, name: c.name, subject: c.subject, ...addMeasurements(sessions, c.id) }));
  const all = concepts.map((c) => addMeasurements(sessions, c.id));
  return { concepts: conceptsOut, summary: { gaps_closed: all.filter((x) => x.outcome.outcome === 'closed').length } };
}

export async function getClassTrajectory(classId, { conceptId = null, since = null, quizId = null, attemptMode = 'all' } = {}) {
  const { data: cls, error } = await activeClassesQuery('id').eq('id', classId).maybeSingle();
  if (error) throw error;
  if (!cls) return null;
  const enrollments = await fetchAllPaginated((batch, from, to) => supabaseAdmin.from('class_enrollments').select('student_id').eq('class_id', classId).order('student_id').range(from, to), { context: 'trajectory.enrollments' });
  const studentIds = [...new Set(enrollments.map((e) => e.student_id).filter(Boolean))];
  const students = studentIds.length ? await fetchAllPaginated((batch, from, to) => supabaseAdmin.from('profiles').select('id, full_name').in('id', batch).order('id').range(from, to), { batches: chunkArray(studentIds, IN_BATCH_SIZE), context: 'trajectory.students' }) : [];
  const events = await loadEvents({ studentIds, scope: { classId }, sources: ['quiz', 'diagnostic'], quizId, attemptMode });
  const byStudent = new Map(studentIds.map((id) => [id, buildSessions(events.filter((e) => e.student_id === id))]));
  const ids = [...new Set(events.map((e) => e.concept_id))];
  const concepts = ids.length ? await fetchAllPaginated((batch, from, to) => supabaseAdmin.from('concepts').select('id, name, subject').in('id', batch).order('id').range(from, to), { batches: chunkArray(ids, IN_BATCH_SIZE), context: 'trajectory.concepts' }) : [];
  const selected = conceptId ? concepts.filter((c) => c.id === conceptId) : concepts;
  const map = Object.fromEntries([...byStudent].map(([id, ss]) => [id, Object.fromEntries(selected.map((c) => [c.id, measurementSeries(ss, c.id)]))]));
  const sinceAt = since ? new Date(since) : new Date(Date.now() - 30 * 86400000);
  const outcomeCounts = { closed: 0, improving: 0, stayed: 0, worsened: 0, insufficient: 0 };
  for (const conceptsById of Object.values(map)) for (const series of Object.values(conceptsById)) outcomeCounts[gapOutcome(series).outcome]++;
  const series = selected.map((c) => {
    const enoughStudents = [...byStudent.values()].filter((ss) => measurementSeries(ss, c.id).length >= MIN_MEASUREMENTS).length;
    const outcomes = { closed: 0, improving: 0, stayed: 0, worsened: 0, insufficient: 0 };
    for (const ss of byStudent.values()) outcomes[gapOutcome(measurementSeries(ss, c.id)).outcome]++;
    const weekly = weeklyClassSeries([...byStudent.values()], c.id);
    return { concept_id: c.id, name: c.name, enough_data: enoughStudents >= MIN_MEASUREMENTS,
      students_with_enough_data: enoughStudents, outcomes, series: weekly };
  });
  const overallWeekly = weeklyClassSeries([...byStudent.values()], null);
  const overall = { enough_data: byStudent.size >= MIN_MEASUREMENTS, series: overallWeekly };
  return { series, overall, outcomes: outcomeCounts, closed_in_window: closedInWindow(map, sinceAt), trending_down: trendingDown(map, students, new Map(concepts.map((c) => [c.id, c.name]))) };
}
