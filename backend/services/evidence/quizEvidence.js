import supabaseAdmin from '../../lib/supabaseAdmin.js';
import { activeClassesQuery, activeQuestionsQuery, activeQuizzesQuery } from '../activeRecords.js';
import { fetchAllPaginated, chunkArray, IN_BATCH_SIZE } from '../insightsService.js';
import { isUsableAnalysis } from '../insightsCalculations.js';

function dbFailure(context, error) {
  console.error(`[quizEvidence.${context}] DB error:`, error?.message || error);
  const err = new Error(`Evidence query failed in ${context}.`);
  err.statusCode = 500;
  err.publicMessage = 'Unable to load the knowledge profile right now. Please try again.';
  return err;
}

export async function loadQuizEvents({ studentIds, classId = null, quizId = null, attemptMode = 'all' }) {
  const ids = [...new Set((studentIds || []).filter(Boolean))];
  if (!ids.length) return [];
  const batches = chunkArray(ids, IN_BATCH_SIZE);
  let classes;
  if (classId) {
    const { data, error } = await activeClassesQuery('id').eq('id', classId).maybeSingle();
    if (error) throw dbFailure('class', error);
    classes = data ? [data] : [];
  } else {
    const enrollments = await fetchAllPaginated((batch, from, to) => supabaseAdmin.from('class_enrollments')
      .select('class_id, student_id').in('student_id', batch).order('id', { ascending: true }).range(from, to),
    { batches, context: 'quizEvidence.enrollments' });
    const classIds = [...new Set(enrollments.map((e) => e.class_id).filter(Boolean))];
    classes = classIds.length ? await fetchAllPaginated((batch, from, to) => activeClassesQuery('id').in('id', batch)
      .order('id', { ascending: true }).range(from, to), { batches: chunkArray(classIds, IN_BATCH_SIZE), context: 'quizEvidence.classes' }) : [];
  }
  const classIds = classes.map((c) => c.id);
  if (!classIds.length) return [];
  const quizzes = await fetchAllPaginated((batch, from, to) => activeQuizzesQuery('id, class_id')
    .in('class_id', batch).in('status', ['published', 'closed']).order('id', { ascending: true }).range(from, to),
  { batches: chunkArray(classIds, IN_BATCH_SIZE), context: 'quizEvidence.quizzes' });
  const filteredQuizzes = quizId ? quizzes.filter((q) => q.id === quizId) : quizzes;
  const quizIds = filteredQuizzes.map((q) => q.id);
  if (!quizIds.length) return [];
  const links = await fetchAllPaginated((batch, from, to) => supabaseAdmin.from('quiz_questions')
    .select('quiz_id, question_id').in('quiz_id', batch)
    .order('quiz_id', { ascending: true })
    .order('position', { ascending: true })
    .order('question_id', { ascending: true })
    .range(from, to),
  { batches: chunkArray(quizIds, IN_BATCH_SIZE), context: 'quizEvidence.quizQuestions' });
  const qIds = [...new Set(links.map((l) => l.question_id).filter(Boolean))];
  const questions = qIds.length ? await fetchAllPaginated((batch, from, to) => activeQuestionsQuery('id, concept_id, class_id')
    .in('id', batch).order('id', { ascending: true }).range(from, to),
  { batches: chunkArray(qIds, IN_BATCH_SIZE), context: 'quizEvidence.questions' }) : [];
  const qById = new Map(questions.map((q) => [q.id, q]));
  const allowedQuizIds = new Set(quizzes.filter((q) => classIds.includes(q.class_id)).map((q) => q.id));
  const scopedLinks = links.filter((l) => allowedQuizIds.has(l.quiz_id) && qById.has(l.question_id));
  const questionIds = [...new Set(scopedLinks.map((l) => l.question_id))];
  const pairBatches = [];
  for (const qBatch of chunkArray(questionIds, IN_BATCH_SIZE)) for (const studentBatch of batches) {
    for (const quizBatch of chunkArray([...allowedQuizIds], IN_BATCH_SIZE)) pairBatches.push({ qBatch, studentBatch, quizBatch });
  }
  const submissions = pairBatches.length ? await fetchAllPaginated(({ qBatch, studentBatch, quizBatch }, from, to) => {
    let query = supabaseAdmin.from('submissions').select('id, quiz_id, question_id, student_id, submitted_at, attempt_number')
      .in('question_id', qBatch).in('student_id', studentBatch).in('quiz_id', quizBatch);
    return query.order('id', { ascending: true }).range(from, to);
  }, { batches: pairBatches, context: 'quizEvidence.submissions' }) : [];
  const subIds = [...new Set(submissions.map((s) => s.id))];
  const analyses = subIds.length ? await fetchAllPaginated((batch, from, to) => supabaseAdmin.from('ai_analyses')
    .select('submission_id, is_correct, root_gap, confidence_score, concept_id').in('submission_id', batch)
    .order('submission_id', { ascending: true }).range(from, to),
  { batches: chunkArray(subIds, IN_BATCH_SIZE), context: 'quizEvidence.analyses' }) : [];
  const analysisById = new Map(analyses.map((a) => [a.submission_id, a]));
  const validPairs = new Set(scopedLinks.map((l) => `${l.quiz_id}::${l.question_id}`));
  const latestRows = submissions.filter((s) => allowedQuizIds.has(s.quiz_id) && qById.has(s.question_id) && validPairs.has(`${s.quiz_id}::${s.question_id}`));
  const selected = attemptMode === 'all' ? latestRows : (await import('../insightAttempts.js')).selectInsightAttempts(latestRows, analyses, attemptMode);
  const events = [];
  for (const sub of selected) {
    const analysis = analysisById.get(sub.id);
    if (!isUsableAnalysis(analysis)) continue;
    const conceptId = analysis.concept_id ?? qById.get(sub.question_id)?.concept_id ?? null;
    if (!conceptId) continue;
    events.push({ event_id: sub.id, quiz_id: sub.quiz_id, attempt_number: sub.attempt_number ?? 1,
      student_id: sub.student_id, concept_id: conceptId, source: 'quiz',
      session_id: `${sub.quiz_id}:${sub.attempt_number ?? 1}`, at: sub.submitted_at,
      correct: analysis.is_correct === true, assisted: false, root_gap: analysis.root_gap ?? null });
  }
  return events;
}
