import { selectInsightAttempts } from './insightAttempts.js';
export { selectInsightAttempts as selectAttempts } from './insightAttempts.js';
import supabaseAdmin from '../lib/supabaseAdmin.js';
import {
  activeQuestionsQuery,
  activeQuizzesQuery,
  getActiveClassById,
} from './activeRecords.js';
import {
  buildAnonymousCheckInCandidates,
  buildHeatmap,
  buildOverview,
  buildRoster,
  buildStudentDetail,
  buildTopicDetail,
  isUsableAnalysis,
  normaliseTopicKey,
  prepareReportCandidates,
} from './insightsCalculations.js';
import { generateReportNarrative } from '../ai/reportAnalysis.js';
import { loadEvents } from '../evidence/index.js';
import { buildSessions, measurementSeries, gapOutcome } from './evidence/evidenceMath.js';

export const PAGE_SIZE = 1000;
export const IN_BATCH_SIZE = 100;

/**
 * Splits an array into consecutive chunks of at most `size` items.
 *
 * @template T
 * @param {T[]} items
 * @param {number} [size=IN_BATCH_SIZE]
 * @returns {T[][]}
 */
export function chunkArray(items, size = IN_BATCH_SIZE) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Reusable pagination + batching helper for Supabase queries.
 *
 * - Loops with `.range(from, to)` until a page returns fewer than `pageSize` rows,
 *   avoiding Supabase's default 1000-row response cap.
 * - When `batches` is provided, runs the paginated loop for every batch (e.g. `.in()`
 *   chunks of <= 100 IDs so PostgREST query URLs stay within length limits).
 *
 * @param {Function} buildQuery - Receives `(batch, from, to)` (or `(null, from, to)` when unbatched)
 *   and returns an awaitable Supabase query promise `{ data, error }`.
 * @param {Object} options
 * @param {Array} [options.batches] - Optional list of batch payloads to iterate over.
 * @param {number} [options.pageSize=PAGE_SIZE] - Page size for `.range()`.
 * @param {string} [options.context='insightsService'] - Label for server-side error logs.
 * @returns {Promise<Array>}
 */
export async function fetchAllPaginated(
  buildQuery,
  { batches = null, pageSize = PAGE_SIZE, context = 'insightsService' } = {}
) {
  const results = [];
  const batchList = batches === null ? [null] : batches;

  for (const batch of batchList) {
    let from = 0;
    while (true) {
      const to = from + pageSize - 1;
      const { data, error } = await buildQuery(batch, from, to);

      if (error) {
        console.error(`[${context}] DB error:`, error.message || error);
        const err = new Error(`DB query failed in ${context}.`);
        err.statusCode = 500;
        err.publicMessage = 'Failed to load class insights. Please try again.';
        throw err;
      }

      const rows = data || [];
      results.push(...rows);

      if (rows.length < pageSize) {
        break;
      }
      from += pageSize;
    }
  }

  return results;
}

/**
 * Keeps only the latest submission per `(student_id, question_id)` pair.
 * Compares `submitted_at` timestamps; breaks exact ties deterministically by `id`.
 *
 * @param {Array<Object>} submissions
 * @returns {Array<Object>}
 */
export function keepLatestSubmissions(submissions) {
  const latestByKey = new Map();

  for (const sub of submissions) {
    const key = `${sub.student_id}::${sub.question_id}`;
    const existing = latestByKey.get(key);
    if (!existing) {
      latestByKey.set(key, sub);
      continue;
    }

    const currentTs = sub.submitted_at ? Date.parse(sub.submitted_at) : 0;
    const existingTs = existing.submitted_at ? Date.parse(existing.submitted_at) : 0;

    if (
      currentTs > existingTs ||
      (currentTs === existingTs && String(sub.id) > String(existing.id))
    ) {
      latestByKey.set(key, sub);
    }
  }

  return [...latestByKey.values()];
}

/**
 * Loads and normalises all class data required for teacher insights:
 *  (a) class (id, name, subject) + optional quiz validation (when `quizId` is given)
 *  (b) enrolled students via class_enrollments -> profiles (id, full_name only)
 *  (c) class (or quiz) questions (including optional `concept_id`)
 *  (d) latest submission per (student_id, question_id), scoped to `quizId` if given
 *  (e) ai_analyses for those latest submissions (including optional `concept_id`)
 *  (f) one batched `concepts` lookup mapping all referenced concept IDs to names
 *
 * Concept attribution rule (groupBy = 'concept'):
 *   - Wrong answers count against the diagnosed root concept (`ai_analyses.concept_id`).
 *   - Correct answers count for the question's tagged concept (`questions.concept_id`).
 *   - Resolved via `effective_concept_id = analysis.concept_id ?? question.concept_id ?? null`.
 *
 * All multi-row queries are paginated via `.range()` and `.in()` lists are chunked
 * into batches of 100 IDs.
 *
 * @param {string} classId
 * @param {Object} [options]
 * @param {string|null} [options.quizId=null]
 * @returns {Promise<Object>}
 */
export async function loadClassDataset(classId, { quizId = null, attemptMode = 'latest' } = {}) {
  // (a) Active class metadata (and optional active quiz verification)
  const [classRes, quizRes] = await Promise.all([
    getActiveClassById(classId, 'id, name, subject'),
    quizId
      ? activeQuizzesQuery('id, class_id, title, status, due_at, created_at')
          .eq('id', quizId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (classRes.error) {
    console.error('[insightsService.loadClassDataset] class DB error:', classRes.error.message);
    const err = new Error('Failed to load class.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to load class insights. Please try again.';
    throw err;
  }

  const classRow = classRes.data;
  if (!classRow) {
    const err = new Error('Class not found.');
    err.statusCode = 404;
    err.publicMessage = 'Class not found.';
    throw err;
  }

  if (quizId) {
    if (quizRes.error) {
      console.error('[insightsService.loadClassDataset] quiz DB error:', quizRes.error.message);
      const err = new Error('Failed to load quiz.');
      err.statusCode = 500;
      err.publicMessage = 'Failed to load class insights. Please try again.';
      throw err;
    }

    const quizRow = quizRes.data;
    if (
      !quizRow ||
      quizRow.class_id !== classId ||
      (quizRow.status !== 'published' && quizRow.status !== 'closed')
    ) {
      const err = new Error('Quiz not found.');
      err.statusCode = 404;
      err.publicMessage = 'Quiz not found.';
      throw err;
    }
  }

  // (b) Enrolled student IDs + joined_at, (c) Class (or quiz) questions, and published/closed quizzes
  let rawQuestions = [];
  let quizzes = [];
  const enrollmentsPromise = fetchAllPaginated(
    (_batch, from, to) =>
      supabaseAdmin
        .from('class_enrollments')
        .select('student_id, joined_at')
        .eq('class_id', classId)
        .order('id', { ascending: true })
        .range(from, to),
    { context: 'insightsService.loadEnrollments' }
  );

  let enrollments;
  if (quizId) {
    const [enr, quizQuestionLinks] = await Promise.all([
      enrollmentsPromise,
      fetchAllPaginated(
        (_batch, from, to) =>
          supabaseAdmin
            .from('quiz_questions')
            .select('question_id')
            .eq('quiz_id', quizId)
            .order('position', { ascending: true })
            .range(from, to),
        { context: 'insightsService.loadQuizQuestions' }
      ),
    ]);
    enrollments = enr;

    const quizQuestionIds = [
      ...new Set(quizQuestionLinks.map((l) => l.question_id).filter(Boolean)),
    ];
    const qRow = quizRes.data;
    quizzes = [
      {
        id: qRow.id,
        title: qRow.title,
        status: qRow.status,
        due_at: qRow.due_at ?? null,
        created_at: qRow.created_at ?? null,
        question_ids: quizQuestionIds,
        question_count: quizQuestionIds.length,
      },
    ];

    if (quizQuestionIds.length > 0) {
      const qIdBatches = chunkArray(quizQuestionIds, IN_BATCH_SIZE);
      rawQuestions = await fetchAllPaginated(
        (idBatch, from, to) =>
          activeQuestionsQuery(
            'id, topic, type, difficulty, content, correct_answer, options, concept_id, created_at'
          )
            .eq('class_id', classId)
            .in('id', idBatch)
            .order('id', { ascending: true })
            .range(from, to),
        { batches: qIdBatches, context: 'insightsService.loadQuestions' }
      );
    }

    // Keep only active question IDs in quizzes[0] so roster counts exclude soft-deleted questions
    const activeQSet = new Set(rawQuestions.map((q) => q.id));
    quizzes[0].question_ids = quizzes[0].question_ids.filter((id) => activeQSet.has(id));
    quizzes[0].question_count = quizzes[0].question_ids.length;
  } else {
    let rawQuizzes;
    [enrollments, rawQuestions, rawQuizzes] = await Promise.all([
      enrollmentsPromise,
      fetchAllPaginated(
        (_batch, from, to) =>
          activeQuestionsQuery(
            'id, topic, type, difficulty, content, correct_answer, options, concept_id, created_at'
          )
            .eq('class_id', classId)
            .order('id', { ascending: true })
            .range(from, to),
        { context: 'insightsService.loadQuestions' }
      ),
      fetchAllPaginated(
        (_batch, from, to) =>
          activeQuizzesQuery('id, title, status, due_at, created_at')
            .eq('class_id', classId)
            .in('status', ['published', 'closed'])
            .order('created_at', { ascending: true })
            .range(from, to),
        { context: 'insightsService.loadQuizzes' }
      ),
    ]);

    const activeQSet = new Set(rawQuestions.map((q) => q.id));
    const visibleQuizIds = rawQuizzes.map((q) => q.id).filter(Boolean);
    const quizQuestionLinks =
      visibleQuizIds.length > 0
        ? await fetchAllPaginated(
            (idBatch, from, to) =>
              supabaseAdmin
                .from('quiz_questions')
                .select('quiz_id, question_id')
                .in('quiz_id', idBatch)
                .order('position', { ascending: true })
                .range(from, to),
            { batches: chunkArray(visibleQuizIds, IN_BATCH_SIZE), context: 'insightsService.loadQuizQuestions' }
          )
        : [];

    const qIdsByQuizId = new Map();
    for (const link of quizQuestionLinks) {
      if (!activeQSet.has(link.question_id)) continue;
      if (!qIdsByQuizId.has(link.quiz_id)) {
        qIdsByQuizId.set(link.quiz_id, new Set());
      }
      qIdsByQuizId.get(link.quiz_id).add(link.question_id);
    }

    quizzes = rawQuizzes.map((q) => {
      const qIds = [...(qIdsByQuizId.get(q.id) || [])];
      return {
        id: q.id,
        title: q.title,
        status: q.status,
        due_at: q.due_at ?? null,
        created_at: q.created_at ?? null,
        question_ids: qIds,
        question_count: qIds.length,
      };
    });
  }

  const joinedAtByStudentId = new Map();
  for (const e of enrollments) {
    if (e.student_id && !joinedAtByStudentId.has(e.student_id)) {
      joinedAtByStudentId.set(e.student_id, e.joined_at ?? null);
    }
  }
  const studentIds = [...joinedAtByStudentId.keys()];
  const questions = rawQuestions.map((q) => ({
    id: q.id,
    topic: q.topic,
    topic_key: normaliseTopicKey(q.topic),
    type: q.type,
    difficulty: q.difficulty,
    content: q.content,
    correct_answer: q.correct_answer,
    options: q.options ?? null,
    concept_id: q.concept_id ?? null,
    created_at: q.created_at ?? null,
  }));
  const questionIds = questions.map((q) => q.id);

  // (b cont.) Student profiles (id, full_name ONLY — batched + paginated)
  const studentBatches = chunkArray(studentIds, IN_BATCH_SIZE);
  const rawProfiles =
    studentBatches.length > 0
      ? await fetchAllPaginated(
          (idBatch, from, to) =>
            supabaseAdmin
              .from('profiles')
              .select('id, full_name')
              .in('id', idBatch)
              .order('id', { ascending: true })
              .range(from, to),
          { batches: studentBatches, context: 'insightsService.loadStudentProfiles' }
        )
      : [];

  const students = rawProfiles
    .map((p) => ({
      id: p.id,
      full_name: p.full_name,
      joined_at: joinedAtByStudentId.get(p.id) ?? null,
    }))
    .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '') || a.id.localeCompare(b.id));

  const enrolledProfileIds = students.map((s) => s.id);

  // (d) Submissions for class/quiz questions by enrolled students (batched on both IDs + paginated)
  let rawSubmissions = [];
  if (questionIds.length > 0 && enrolledProfileIds.length > 0) {
    const questionBatches = chunkArray(questionIds, IN_BATCH_SIZE);
    const enrolledBatches = chunkArray(enrolledProfileIds, IN_BATCH_SIZE);
    const pairBatches = [];
    for (const qBatch of questionBatches) {
      for (const sBatch of enrolledBatches) {
        pairBatches.push({ qBatch, sBatch });
      }
    }

    rawSubmissions = await fetchAllPaginated(
      ({ qBatch, sBatch }, from, to) => {
        let query = supabaseAdmin
          .from('submissions')
          .select('id, quiz_id, question_id, student_id, answer_content, submitted_at, attempt_number')
          .in('question_id', qBatch)
          .in('student_id', sBatch);
        if (quizId) {
          query = query.eq('quiz_id', quizId);
        }
        return query.order('id', { ascending: true }).range(from, to);
      },
      { batches: pairBatches, context: 'insightsService.loadSubmissions' }
    );
  }

  // Exclude submissions belonging to soft-deleted (or draft/non-visible) quizzes
  const activeQuizIdSet = new Set(quizzes.map((q) => q.id));
  if (rawSubmissions.length > 0) {
    rawSubmissions = rawSubmissions.filter(
      (sub) => !sub.quiz_id || activeQuizIdSet.has(sub.quiz_id)
    );
  }

  // (e) AI analyses for all loaded submissions (covers both latest mastery and per-quiz roster counts)
  const allSubmissionIds = [...new Set(rawSubmissions.map((s) => s.id).filter(Boolean))];
  const submissionBatches = chunkArray(allSubmissionIds, IN_BATCH_SIZE);
  const rawAnalyses =
    submissionBatches.length > 0
      ? await fetchAllPaginated(
          (idBatch, from, to) =>
            supabaseAdmin
              .from('ai_analyses')
              .select('submission_id, is_correct, root_gap, explanation, teacher_report, confidence_score, concept_id')
              .in('submission_id', idBatch)
              .order('id', { ascending: true })
              .range(from, to),
          { batches: submissionBatches, context: 'insightsService.loadAnalyses' }
        )
      : [];

  const questionById = new Map(questions.map((q) => [q.id, q]));
  const analysisBySubmissionId = new Map(rawAnalyses.map((a) => [a.submission_id, a]));
  const selectedSubmissions = selectInsightAttempts(rawSubmissions, rawAnalyses, attemptMode);
  const latestSubmissions = keepLatestSubmissions(selectedSubmissions);

  // (f) One batched lookup for all referenced concept names (questions + analyses)
  const referencedConceptIds = new Set();
  for (const q of questions) {
    if (q.concept_id) referencedConceptIds.add(q.concept_id);
  }
  for (const a of rawAnalyses) {
    if (a.concept_id) referencedConceptIds.add(a.concept_id);
  }

  const conceptNames = {};
  if (referencedConceptIds.size > 0) {
    const conceptBatches = chunkArray([...referencedConceptIds], IN_BATCH_SIZE);
    const conceptRows = await fetchAllPaginated(
      (idBatch, from, to) =>
        supabaseAdmin
          .from('concepts')
          .select('id, name')
          .in('id', idBatch)
          .order('id', { ascending: true })
          .range(from, to),
      { batches: conceptBatches, context: 'insightsService.loadConceptNames' }
    );
    for (const row of conceptRows) {
      conceptNames[row.id] = row.name;
    }
  }

  // Normalised answer records combining question info, student answer, concept attribution, and usable analysis
  const answers = [];
  for (const sub of latestSubmissions) {
    const question = questionById.get(sub.question_id);
    if (!question) continue;

    const rawAnalysis = analysisBySubmissionId.get(sub.id) || null;
    const analysed = isUsableAnalysis(rawAnalysis);
    const questionConceptId = question.concept_id ?? null;
    const analysisConceptId = analysed ? (rawAnalysis.concept_id ?? null) : null;
    const effectiveConceptId = analysed
      ? (analysisConceptId ?? questionConceptId)
      : questionConceptId;

    answers.push({
      submission_id: sub.id,
      quiz_id: sub.quiz_id ?? null,
      attempt_number: sub.attempt_number ?? 1,
      question_id: sub.question_id,
      student_id: sub.student_id,
      answer_content: sub.answer_content,
      submitted_at: sub.submitted_at,
      topic: question.topic,
      topic_key: question.topic_key,
      question_concept_id: questionConceptId,
      analysis_concept_id: analysisConceptId,
      effective_concept_id: effectiveConceptId,
      concept_name: effectiveConceptId ? (conceptNames[effectiveConceptId] ?? null) : null,
      question_type: question.type,
      difficulty: question.difficulty,
      question_content: question.content,
      correct_answer: question.correct_answer,
      options: question.options,
      analysed,
      is_correct: analysed ? Boolean(rawAnalysis.is_correct) : null,
      root_gap: analysed ? rawAnalysis.root_gap : null,
      explanation: analysed ? rawAnalysis.explanation : null,
      teacher_report: analysed ? rawAnalysis.teacher_report : null,
      confidence_score:
        analysed && rawAnalysis.confidence_score !== null && rawAnalysis.confidence_score !== undefined
          ? Number(rawAnalysis.confidence_score)
          : null,
    });
  }

  const quizSubmissions = rawSubmissions.map((sub) => {
    const rawAnalysis = analysisBySubmissionId.get(sub.id) || null;
    const analysed = isUsableAnalysis(rawAnalysis);
    return {
      submission_id: sub.id,
      quiz_id: sub.quiz_id ?? null,
      question_id: sub.question_id,
      student_id: sub.student_id,
      attempt_number: sub.attempt_number ?? 1,
      submitted_at: sub.submitted_at ?? null,
      analysed,
      is_correct: analysed ? Boolean(rawAnalysis.is_correct) : null,
    };
  });

  return {
    class: {
      id: classRow.id,
      name: classRow.name,
      subject: classRow.subject,
    },
    students,
    questions,
    quizzes,
    answers,
    quizSubmissions,
    conceptNames,
  };
}

/**
 * Loads the class dataset and builds the student x quiz roster (published & closed quizzes only).
 * No response pagination: assumes a single class has at most ~100–200 students (typical JHS class <= 80).
 *
 * @param {string} classId
 * @param {Object} [options]
 * @returns {Promise<{ students: Array, quizzes: Array }>}
 */
export async function getClassRoster(classId, { now } = {}) {
  const dataset = await loadClassDataset(classId);
  return buildRoster(dataset, { now });
}

async function attachHeatmapDiagnosticThresholds(heatmap, classId, { quizId = null, groupBy = 'topic' } = {}) {
  if (!heatmap || groupBy !== 'concept' || !Array.isArray(heatmap.students) || heatmap.students.length === 0) {
    return heatmap;
  }
  const { getClassDiagnosticThresholds } = await import('./diagnostics/diagnosticService.js');
  const thresholdMap = await getClassDiagnosticThresholds(classId, { quizId });
  if (!thresholdMap || Object.keys(thresholdMap).length === 0) {
    return heatmap;
  }
  for (const student of heatmap.students) {
    const byOrigin = thresholdMap[student.id];
    if (!byOrigin || !student.cells) continue;
    for (const [originConceptId, thresholdName] of Object.entries(byOrigin)) {
      if (student.cells[originConceptId] && thresholdName) {
        student.cells[originConceptId].threshold_concept = thresholdName;
      }
    }
  }
  return heatmap;
}

/**
 * Loads the class dataset ONCE and returns both overview and heatmap payloads.
 * Avoids running `loadClassDataset` twice when ClassInsightsPage loads.
 *
 * @param {string} classId
 * @param {Object} [options]
 * @returns {Promise<{ overview: Object, heatmap: Object }>}
 */
export async function getClassDashboard(classId, { quizId = null, groupBy = 'topic', attemptMode = 'latest' } = {}) {
  const dataset = await loadClassDataset(classId, { quizId, attemptMode });
  const heatmap = await attachHeatmapDiagnosticThresholds(
    buildHeatmap(dataset, { groupBy }),
    classId,
    { quizId, groupBy }
  );
  return {
    overview: buildOverview(dataset, { groupBy }),
    heatmap,
  };
}

/**
 * Loads the class dataset and builds the teacher overview metrics.
 *
 * @param {string} classId
 * @param {Object} [options]
 * @returns {Promise<Object>}
 */
export async function getClassOverview(classId, { quizId = null, groupBy = 'topic', attemptMode = 'latest' } = {}) {
  const dataset = await loadClassDataset(classId, { quizId, attemptMode });
  return buildOverview(dataset, { groupBy });
}

/**
 * Loads the class dataset and builds the aggregate-only students x topics/concepts heatmap.
 *
 * @param {string} classId
 * @param {Object} [options]
 * @returns {Promise<Object>}
 */
export async function getClassHeatmap(classId, { quizId = null, groupBy = 'topic', attemptMode = 'latest' } = {}) {
  const dataset = await loadClassDataset(classId, { quizId, attemptMode });
  return attachHeatmapDiagnosticThresholds(
    buildHeatmap(dataset, { groupBy }),
    classId,
    { quizId, groupBy }
  );
}

/**
 * Loads the class dataset and builds a single student's drill-down view.
 * Throws a 404 with identical messaging whether the student doesn't exist
 * or is simply not enrolled in this class (prevents student ID probing).
 *
 * @param {string} classId
 * @param {string} studentId
 * @param {Object} [options]
 * @returns {Promise<Object>}
 */
export async function getStudentInsights(
  classId,
  studentId,
  { quizId = null, groupBy = 'topic', attemptMode = 'latest' } = {}
) {
  const dataset = await loadClassDataset(classId, { quizId, attemptMode });
  const detail = buildStudentDetail(dataset, studentId, { groupBy });

  if (!detail) {
    const err = new Error('Student not found in this class.');
    err.statusCode = 404;
    err.publicMessage = 'Student not found in this class.';
    throw err;
  }

  const { getStudentDiagnosticsForClass } = await import('./diagnostics/diagnosticService.js');
  detail.diagnostics = await getStudentDiagnosticsForClass(classId, studentId);

  return detail;
}

/**
 * Loads prerequisite concept names (`builds_on`) for a single concept ID.
 */
async function loadPrerequisiteNames(conceptId) {
  const { data: edges, error: edgesError } = await supabaseAdmin
    .from('concept_prerequisites')
    .select('prerequisite_id')
    .eq('concept_id', conceptId);

  if (edgesError) {
    console.error('[insightsService.loadPrerequisiteNames] edges DB error:', edgesError.message);
    const err = new Error('Failed to load concept prerequisites.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to load class insights. Please try again.';
    throw err;
  }

  const prereqIds = [...new Set((edges || []).map((e) => e.prerequisite_id).filter(Boolean))];
  if (prereqIds.length === 0) return [];

  const { data: prereqConcepts, error: conceptsError } = await supabaseAdmin
    .from('concepts')
    .select('id, name')
    .in('id', prereqIds);

  if (conceptsError) {
    console.error('[insightsService.loadPrerequisiteNames] concepts DB error:', conceptsError.message);
    const err = new Error('Failed to load prerequisite concept names.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to load class insights. Please try again.';
    throw err;
  }

  return (prereqConcepts || [])
    .map((c) => c.name)
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
}

/**
 * Loads the class dataset and builds the class-wide drill-down for one topic or concept.
 * Throws a structured 404 if no matching topic/concept exists in this class/quiz dataset.
 *
 * @param {string} classId
 * @param {string} rawKey
 * @param {Object} [options]
 * @returns {Promise<Object>}
 */
export async function getTopicInsights(
  classId,
  rawKey,
  { quizId = null, groupBy = 'topic', attemptMode = 'latest' } = {}
) {
  const dataset = await loadClassDataset(classId, { quizId, attemptMode });
  const detail = buildTopicDetail(dataset, rawKey, { groupBy });

  if (!detail) {
    const label = groupBy === 'concept' ? 'Concept' : 'Topic';
    const err = new Error(`${label} not found in this class.`);
    err.statusCode = 404;
    err.publicMessage = `${label} not found in this class.`;
    throw err;
  }

  if (groupBy === 'concept') {
    detail.builds_on = await loadPrerequisiteNames(detail.topic.key);
  }

  return detail;
}

/**
 * Counts usable analysed answers belonging to currently enrolled students and questions in `dataset`.
 */
function countUsableAnalysedAnswers(dataset) {
  const studentIds = new Set((dataset?.students || []).map((s) => s.id));
  const questionIds = new Set((dataset?.questions || []).map((q) => q.id));
  let count = 0;
  for (const ans of dataset?.answers || []) {
    if (ans.analysed && studentIds.has(ans.student_id) && questionIds.has(ans.question_id)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Resolves anonymous student labels ("Student 1" ..) against the stored `label -> student_id` map
 * and the class's currently enrolled students. A student who has left the class resolves to
 * `full_name: null` ("Former student" in the UI).
 */
function resolveCheckInStudents(labels, labelToStudentId, enrolledStudents) {
  const enrolledNameById = new Map((enrolledStudents || []).map((s) => [s.id, s.full_name ?? null]));
  const map = labelToStudentId && typeof labelToStudentId === 'object' ? labelToStudentId : {};
  const resolved = [];

  for (const label of Array.isArray(labels) ? labels : []) {
    if (typeof label !== 'string') continue;
    const studentId = map[label];
    if (!studentId) continue;
    resolved.push({
      label,
      student_id: studentId,
      full_name: enrolledNameById.has(studentId) ? enrolledNameById.get(studentId) : null,
    });
  }

  return resolved;
}

/**
 * Generates and persists the teacher class gap report (top 3 code-ranked weak topics/concepts +
 * AI narrative, headline, teaching actions, anonymous check-ins, and warm-up question; degrading
 * deterministically on any AI or parse failure).
 *
 * @param {string} classId
 * @param {Object} [options]
 * @param {string|null} [options.quizId=null]
 * @param {'topic'|'concept'} [options.groupBy='topic']
 * @param {string|null} [options.generatedBy=null]
 * @returns {Promise<Object>}
 */
async function buildTrajectoryImprovement(classId, quizId, attemptMode) {
  const roster = await fetchAllPaginated((batch, from, to) => supabaseAdmin.from('class_enrollments').select('student_id').eq('class_id', classId).order('student_id').range(from, to), { context: 'report.trajectoryRoster' });
  const studentIds = [...new Set(roster.map((r) => r.student_id).filter(Boolean))];
  const events = await loadEvents({ studentIds, scope: { classId }, sources: ['quiz', 'diagnostic'], quizId, attemptMode });
  const byStudent = new Map(studentIds.map((id) => [id, buildSessions(events.filter((e) => e.student_id === id))]));
  const concepts = [...new Set(events.map((e) => e.concept_id))];
  let closed = 0, worsened = 0, best = null;
  for (const sessions of byStudent.values()) for (const conceptId of concepts) {
    const series = measurementSeries(sessions, conceptId), result = gapOutcome(series);
    if (result.outcome === 'closed') closed++;
    if (result.outcome === 'worsened') worsened++;
    if (result.first !== null && result.first < 0.5 && result.latest !== null) {
      const gain = result.latest - result.first;
      if (gain > (best?.gain ?? 0)) best = { gain, concept_id: conceptId };
    }
  }
  let biggest_improvement = 'No measurable improvement yet';
  if (best?.gain > 0) {
    const { data } = await supabaseAdmin.from('concepts').select('name').eq('id', best.concept_id).maybeSingle();
    biggest_improvement = data?.name ?? biggest_improvement;
  }
  return { closed, worsened, biggest_improvement };
}

export async function generateClassReport(
  classId,
  { quizId = null, groupBy = 'topic', attemptMode = 'latest', generatedBy = null } = {}
) {
  const dataset = await loadClassDataset(classId, { quizId, attemptMode });
  const plan = prepareReportCandidates(dataset, { groupBy });
  const generated_at = new Date().toISOString();

  if (!plan.canGenerate) {
    return {
      id: null,
      generated_at,
      group_by: groupBy,
      status: null,
      based_on: plan.based_on,
      ai_generated: false,
      reason: plan.reason,
      headline: null,
      gaps: [],
      teaching_actions: [],
      students_to_check_in_with: [],
      warmup_question: null,
      improvement: null,
      stale: false,
      new_analysed_since: 0,
    };
  }

  const { anonymousStudents, labelToStudentId } = buildAnonymousCheckInCandidates(dataset, {
    groupBy,
  });

  const improvement = await buildTrajectoryImprovement(classId, quizId, 'all');
  const narrative = await generateReportNarrative({
    className: dataset.class.name,
    subject: dataset.class.subject,
    candidates: plan.candidates,
    anonymousStudents,
    improvement,
    classId: dataset.class?.id ?? classId,
    schoolId: dataset.class?.school_id ?? null,
  });

  // Store label -> student_id (IDs only, never student names) in content JSONB
  const content = {
    attempt_mode: attemptMode,
    based_on: plan.based_on,
    ai_generated: narrative.ai_generated,
    reason: null,
    headline: narrative.headline,
    gaps: narrative.gaps,
    teaching_actions: narrative.teaching_actions,
    students_to_check_in_with: narrative.students_to_check_in_with,
    student_label_map: labelToStudentId,
    warmup_question: narrative.warmup_question,
    improvement: narrative.improvement,
  };

  const modelUsed = narrative.ai_generated
    ? (process.env.GEMINI_MODEL || '').trim() || 'gemini-3.8-flash'
    : null;

  const { data: savedRow, error: insertError } = await supabaseAdmin
    .from('class_summaries')
    .insert({
      class_id: classId,
      quiz_id: quizId ?? null,
      group_by: groupBy,
      attempt_mode: attemptMode,
      content,
      status: narrative.status,
      source_analysed_count: plan.based_on.analysed_answers,
      model: modelUsed,
      generated_by: generatedBy ?? null,
      generated_at,
    })
    .select('id, generated_at, status, source_analysed_count')
    .single();

  if (insertError) {
    console.error('[insightsService.generateClassReport] DB insert error:', insertError.message || insertError);
    const err = new Error('Failed to save class report.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to save class report. Please try again.';
    throw err;
  }

  const resolvedCheckIns = resolveCheckInStudents(
    narrative.students_to_check_in_with,
    labelToStudentId,
    dataset.students
  );

  return {
    id: savedRow.id,
    generated_at: savedRow.generated_at ?? generated_at,
    group_by: groupBy,
    status: savedRow.status ?? narrative.status,
    based_on: plan.based_on,
    ai_generated: narrative.ai_generated,
    reason: null,
    headline: narrative.headline,
    gaps: narrative.gaps,
    teaching_actions: narrative.teaching_actions,
    students_to_check_in_with: resolvedCheckIns,
    warmup_question: narrative.warmup_question,
    improvement: narrative.improvement,
    stale: false,
    new_analysed_since: 0,
  };
}

/**
 * Loads the latest saved class report for `(classId, quizId, groupBy)` without calling the AI,
 * resolving current enrolled student names and computing staleness against the live scope count.
 * Returns `{ report: null }` when no report has been generated for this scope yet.
 *
 * @param {string} classId
 * @param {Object} [options]
 * @param {string|null} [options.quizId=null]
 * @param {'topic'|'concept'} [options.groupBy='topic']
 * @returns {Promise<Object>}
 */
export async function getLatestClassReport(classId, { quizId = null, groupBy = 'topic', attemptMode = 'latest' } = {}) {
  const dataset = await loadClassDataset(classId, { quizId, attemptMode });

  let query = supabaseAdmin
    .from('class_summaries')
    .select(
      'id, class_id, quiz_id, group_by, attempt_mode, content, status, source_analysed_count, model, generated_by, generated_at'
    )
    .eq('class_id', classId)
    .eq('group_by', groupBy)
    .eq('attempt_mode', attemptMode);

  if (quizId) {
    query = query.eq('quiz_id', quizId);
  } else {
    query = query.is('quiz_id', null);
  }

  query = query.order('generated_at', { ascending: false });
  const summaries = await fetchAllPaginated(
    (_batch, from, to) => query.range(from, to),
    { context: 'insightsService.getLatestClassReport' }
  );
  const row = summaries[0] ?? null;
  if (!row) {
    return { report: null };
  }

  const currentAnalysedCount = countUsableAnalysedAnswers(dataset);
  const sourceCount = Number(row.source_analysed_count ?? 0);
  const new_analysed_since = Math.max(0, currentAnalysedCount - sourceCount);
  const stale = currentAnalysedCount > sourceCount;

  const storedContent = row.content && typeof row.content === 'object' ? row.content : {};
  const resolvedCheckIns = resolveCheckInStudents(
    storedContent.students_to_check_in_with,
    storedContent.student_label_map,
    dataset.students
  );

  return {
    id: row.id,
    generated_at: row.generated_at,
    group_by: row.group_by,
    status: row.status,
    based_on: storedContent.based_on ?? { students: 0, analysed_answers: sourceCount },
    ai_generated: Boolean(storedContent.ai_generated),
    reason: storedContent.reason ?? null,
    headline: storedContent.headline ?? null,
    gaps: Array.isArray(storedContent.gaps) ? storedContent.gaps : [],
    teaching_actions: Array.isArray(storedContent.teaching_actions)
      ? storedContent.teaching_actions
      : [],
    students_to_check_in_with: resolvedCheckIns,
    warmup_question: storedContent.warmup_question ?? null,
    improvement: storedContent.improvement ?? null,
    stale,
    new_analysed_since,
  };
}

/**
 * Requeues all failed analysis_jobs belonging to submissions in a class so the
 * background worker retries them automatically.
 *
 * @param {string} classId
 * @returns {Promise<{ requeued: number }>}
 */
export async function retryFailedAnalyses(classId) {
  const [questions, activeQuizzes] = await Promise.all([
    fetchAllPaginated(
      (_batch, from, to) =>
        activeQuestionsQuery('id')
          .eq('class_id', classId)
          .order('id', { ascending: true })
          .range(from, to),
      { context: 'insightsService.retryFailedAnalyses.questions' }
    ),
    fetchAllPaginated(
      (_batch, from, to) =>
        activeQuizzesQuery('id')
          .eq('class_id', classId)
          .order('id', { ascending: true })
          .range(from, to),
      { context: 'insightsService.retryFailedAnalyses.quizzes' }
    ),
  ]);

  const questionIds = questions.map((q) => q.id).filter(Boolean);
  const activeQuizIds = new Set(activeQuizzes.map((q) => q.id).filter(Boolean));
  if (questionIds.length === 0 || activeQuizIds.size === 0) {
    return { requeued: 0 };
  }

  const questionBatches = chunkArray(questionIds, IN_BATCH_SIZE);
  const submissions = await fetchAllPaginated(
    (qBatch, from, to) =>
      supabaseAdmin
        .from('submissions')
        .select('id, quiz_id')
        .in('question_id', qBatch)
        .order('id', { ascending: true })
        .range(from, to),
    { batches: questionBatches, context: 'insightsService.retryFailedAnalyses.submissions' }
  );

  const submissionIds = [
    ...new Set(
      submissions
        .filter((s) => !s.quiz_id || activeQuizIds.has(s.quiz_id))
        .map((s) => s.id)
        .filter(Boolean)
    ),
  ];
  if (submissionIds.length === 0) {
    return { requeued: 0 };
  }

  const nowIso = new Date().toISOString();
  const submissionBatches = chunkArray(submissionIds, IN_BATCH_SIZE);
  let requeued = 0;

  for (const subBatch of submissionBatches) {
    const { data, error } = await supabaseAdmin
      .from('analysis_jobs')
      .update({
        status: 'pending',
        attempts: 0,
        locked_at: null,
        last_error: null,
        run_after: nowIso,
        updated_at: nowIso,
      })
      .eq('status', 'failed')
      .in('submission_id', subBatch)
      .select('id');

    if (error) {
      console.error('[insightsService.retryFailedAnalyses] DB error:', error.message || error);
      const err = new Error('Failed to requeue failed analysis jobs.');
      err.statusCode = 500;
      err.publicMessage = 'Could not retry failed analyses right now. Please try again.';
      throw err;
    }

    requeued += (data || []).length;
  }

  return { requeued };
}
