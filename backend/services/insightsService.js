import supabaseAdmin from '../lib/supabaseAdmin.js';
import {
  buildHeatmap,
  buildOverview,
  buildStudentDetail,
  buildTopicDetail,
  isUsableAnalysis,
  normaliseTopicKey,
  prepareReportCandidates,
} from './insightsCalculations.js';
import { generateReportNarrative } from '../ai/reportAnalysis.js';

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
 *  (a) class (id, name, subject)
 *  (b) enrolled students via class_enrollments -> profiles (id, full_name only)
 *  (c) class questions (id, topic, type, difficulty, content, correct_answer, options)
 *  (d) latest submission per (student_id, question_id)
 *  (e) ai_analyses for those latest submissions
 *
 * All multi-row queries are paginated via `.range()` and `.in()` lists are chunked
 * into batches of 100 IDs.
 *
 * @param {string} classId
 * @returns {Promise<Object>}
 */
export async function loadClassDataset(classId) {
  // (a) Class metadata
  const { data: classRow, error: classError } = await supabaseAdmin
    .from('classes')
    .select('id, name, subject')
    .eq('id', classId)
    .maybeSingle();

  if (classError) {
    console.error('[insightsService.loadClassDataset] class DB error:', classError.message);
    const err = new Error('Failed to load class.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to load class insights. Please try again.';
    throw err;
  }

  if (!classRow) {
    const err = new Error('Class not found.');
    err.statusCode = 404;
    err.publicMessage = 'Class not found.';
    throw err;
  }

  // (b) Enrolled student IDs + (c) Class questions (both paginated)
  const [enrollments, rawQuestions] = await Promise.all([
    fetchAllPaginated(
      (_batch, from, to) =>
        supabaseAdmin
          .from('class_enrollments')
          .select('student_id')
          .eq('class_id', classId)
          .order('id', { ascending: true })
          .range(from, to),
      { context: 'insightsService.loadEnrollments' }
    ),
    fetchAllPaginated(
      (_batch, from, to) =>
        supabaseAdmin
          .from('questions')
          .select('id, topic, type, difficulty, content, correct_answer, options, created_at')
          .eq('class_id', classId)
          .order('id', { ascending: true })
          .range(from, to),
      { context: 'insightsService.loadQuestions' }
    ),
  ]);

  const studentIds = [...new Set(enrollments.map((e) => e.student_id).filter(Boolean))];
  const questions = rawQuestions.map((q) => ({
    id: q.id,
    topic: q.topic,
    topic_key: normaliseTopicKey(q.topic),
    type: q.type,
    difficulty: q.difficulty,
    content: q.content,
    correct_answer: q.correct_answer,
    options: q.options ?? null,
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
    .map((p) => ({ id: p.id, full_name: p.full_name }))
    .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || '') || a.id.localeCompare(b.id));

  const enrolledProfileIds = students.map((s) => s.id);

  // (d) Submissions for class questions by enrolled students (batched on both IDs + paginated)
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
      ({ qBatch, sBatch }, from, to) =>
        supabaseAdmin
          .from('submissions')
          .select('id, question_id, student_id, answer_content, submitted_at')
          .in('question_id', qBatch)
          .in('student_id', sBatch)
          .order('id', { ascending: true })
          .range(from, to),
      { batches: pairBatches, context: 'insightsService.loadSubmissions' }
    );
  }

  // Keep only the latest submission per (student_id, question_id)
  const latestSubmissions = keepLatestSubmissions(rawSubmissions);

  // (e) AI analyses for the latest submissions (batched + paginated)
  const latestSubmissionIds = latestSubmissions.map((s) => s.id);
  const submissionBatches = chunkArray(latestSubmissionIds, IN_BATCH_SIZE);
  const rawAnalyses =
    submissionBatches.length > 0
      ? await fetchAllPaginated(
          (idBatch, from, to) =>
            supabaseAdmin
              .from('ai_analyses')
              .select('submission_id, is_correct, root_gap, explanation, teacher_report, confidence_score')
              .in('submission_id', idBatch)
              .order('id', { ascending: true })
              .range(from, to),
          { batches: submissionBatches, context: 'insightsService.loadAnalyses' }
        )
      : [];

  const questionById = new Map(questions.map((q) => [q.id, q]));
  const analysisBySubmissionId = new Map(rawAnalyses.map((a) => [a.submission_id, a]));

  // Normalised answer records combining question info, student answer, and usable analysis
  const answers = [];
  for (const sub of latestSubmissions) {
    const question = questionById.get(sub.question_id);
    if (!question) continue;

    const rawAnalysis = analysisBySubmissionId.get(sub.id) || null;
    const analysed = isUsableAnalysis(rawAnalysis);

    answers.push({
      submission_id: sub.id,
      question_id: sub.question_id,
      student_id: sub.student_id,
      answer_content: sub.answer_content,
      submitted_at: sub.submitted_at,
      topic: question.topic,
      topic_key: question.topic_key,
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

  return {
    class: {
      id: classRow.id,
      name: classRow.name,
      subject: classRow.subject,
    },
    students,
    questions,
    answers,
  };
}

/**
 * Loads the class dataset ONCE and returns both overview and heatmap payloads.
 * Avoids running `loadClassDataset` twice when ClassInsightsPage loads.
 *
 * @param {string} classId
 * @returns {Promise<{ overview: Object, heatmap: Object }>}
 */
export async function getClassDashboard(classId) {
  const dataset = await loadClassDataset(classId);
  return {
    overview: buildOverview(dataset),
    heatmap: buildHeatmap(dataset),
  };
}

/**
 * Loads the class dataset and builds the teacher overview metrics.
 *
 * @param {string} classId
 * @returns {Promise<Object>}
 */
export async function getClassOverview(classId) {
  const dataset = await loadClassDataset(classId);
  return buildOverview(dataset);
}

/**
 * Loads the class dataset and builds the aggregate-only students x topics heatmap.
 *
 * @param {string} classId
 * @returns {Promise<Object>}
 */
export async function getClassHeatmap(classId) {
  const dataset = await loadClassDataset(classId);
  return buildHeatmap(dataset);
}

/**
 * Loads the class dataset and builds a single student's drill-down view.
 * Throws a 404 with identical messaging whether the student doesn't exist
 * or is simply not enrolled in this class (prevents student ID probing).
 *
 * @param {string} classId
 * @param {string} studentId
 * @returns {Promise<Object>}
 */
export async function getStudentInsights(classId, studentId) {
  const dataset = await loadClassDataset(classId);
  const detail = buildStudentDetail(dataset, studentId);

  if (!detail) {
    const err = new Error('Student not found in this class.');
    err.statusCode = 404;
    err.publicMessage = 'Student not found in this class.';
    throw err;
  }

  return detail;
}

/**
 * Loads the class dataset and builds the class-wide drill-down for one topic.
 * Throws a structured 404 if no question in the class matches the normalised topic key.
 *
 * @param {string} classId
 * @param {string} rawTopicKey
 * @returns {Promise<Object>}
 */
export async function getTopicInsights(classId, rawTopicKey) {
  const dataset = await loadClassDataset(classId);
  const detail = buildTopicDetail(dataset, rawTopicKey);

  if (!detail) {
    const err = new Error('Topic not found in this class.');
    err.statusCode = 404;
    err.publicMessage = 'Topic not found in this class.';
    throw err;
  }

  return detail;
}

/**
 * Generates the teacher class gap report (top 3 code-ranked weak topics + AI narrative,
 * degrading deterministically on any AI failure).
 *
 * @param {string} classId
 * @returns {Promise<Object>}
 */
export async function generateClassReport(classId) {
  const dataset = await loadClassDataset(classId);
  const plan = prepareReportCandidates(dataset);
  const generated_at = new Date().toISOString();

  if (!plan.canGenerate) {
    return {
      generated_at,
      based_on: plan.based_on,
      ai_generated: false,
      reason: plan.reason,
      gaps: [],
    };
  }

  const { ai_generated, gaps } = await generateReportNarrative({
    className: dataset.class.name,
    subject: dataset.class.subject,
    candidates: plan.candidates,
  });

  return {
    generated_at,
    based_on: plan.based_on,
    ai_generated,
    reason: null,
    gaps,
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
  const questions = await fetchAllPaginated(
    (_batch, from, to) =>
      supabaseAdmin
        .from('questions')
        .select('id')
        .eq('class_id', classId)
        .order('id', { ascending: true })
        .range(from, to),
    { context: 'insightsService.retryFailedAnalyses.questions' }
  );

  const questionIds = questions.map((q) => q.id).filter(Boolean);
  if (questionIds.length === 0) {
    return { requeued: 0 };
  }

  const questionBatches = chunkArray(questionIds, IN_BATCH_SIZE);
  const submissions = await fetchAllPaginated(
    (qBatch, from, to) =>
      supabaseAdmin
        .from('submissions')
        .select('id')
        .in('question_id', qBatch)
        .order('id', { ascending: true })
        .range(from, to),
    { batches: questionBatches, context: 'insightsService.retryFailedAnalyses.submissions' }
  );

  const submissionIds = [...new Set(submissions.map((s) => s.id).filter(Boolean))];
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
