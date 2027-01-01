// backend/services/evidence/diagnosticEvidence.js
// Evidence adapter for diagnostic_steps. Skips 'ungraded' verdicts.
// Class-scoped teacher profiles include only diagnostics whose quiz belongs to that class.

import supabaseAdmin from '../../lib/supabaseAdmin.js';
import { activeClassesQuery, activeQuizzesQuery } from '../activeRecords.js';
import { fetchAllPaginated, chunkArray, IN_BATCH_SIZE } from '../insightsService.js';

export async function loadDiagnosticEvents({ studentIds, classId = null, quizId = null }) {
  const ids = [...new Set((studentIds || []).filter(Boolean))];
  if (!ids.length) return [];

  let classIds = [];
  if (classId) {
    const { data, error } = await activeClassesQuery('id').eq('id', classId).maybeSingle();
    if (error) {
      console.error('[diagnosticEvidence.class] DB error:', error.message);
      return [];
    }
    if (!data) return [];
    classIds = [data.id];
  } else {
    const enrollments = await fetchAllPaginated(
      (batch, from, to) =>
        supabaseAdmin
          .from('class_enrollments')
          .select('class_id, student_id')
          .in('student_id', batch)
          .order('id', { ascending: true })
          .range(from, to),
      { batches: chunkArray(ids, IN_BATCH_SIZE), context: 'diagnosticEvidence.enrollments' }
    );
    const enrolledClassIds = [...new Set(enrollments.map((e) => e.class_id).filter(Boolean))];
    if (!enrolledClassIds.length) return [];
    const classes = await fetchAllPaginated(
      (batch, from, to) =>
        activeClassesQuery('id')
          .in('id', batch)
          .order('id', { ascending: true })
          .range(from, to),
      { batches: chunkArray(enrolledClassIds, IN_BATCH_SIZE), context: 'diagnosticEvidence.classes' }
    );
    classIds = classes.map((c) => c.id);
  }

  if (!classIds.length) return [];

  const quizzes = await fetchAllPaginated(
    (batch, from, to) =>
      activeQuizzesQuery('id, class_id')
        .in('class_id', batch)
        .in('status', ['published', 'closed'])
        .order('id', { ascending: true })
        .range(from, to),
    { batches: chunkArray(classIds, IN_BATCH_SIZE), context: 'diagnosticEvidence.quizzes' }
  );
  const quizIds = (quizId ? quizzes.filter((q) => q.id === quizId) : quizzes).map((q) => q.id);
  if (!quizIds.length) return [];

  const sessionBatches = [];
  for (const sBatch of chunkArray(ids, IN_BATCH_SIZE)) {
    for (const qBatch of chunkArray(quizIds, IN_BATCH_SIZE)) {
      sessionBatches.push({ sBatch, qBatch });
    }
  }

  const sessions = await fetchAllPaginated(
    ({ sBatch, qBatch }, from, to) =>
      supabaseAdmin
        .from('diagnostic_sessions')
        .select('id, student_id, quiz_id')
        .in('student_id', sBatch)
        .in('quiz_id', qBatch)
        .order('id', { ascending: true })
        .range(from, to),
    { batches: sessionBatches, context: 'diagnosticEvidence.sessions' }
  );
  if (!sessions.length) return [];

  const studentBySession = new Map(sessions.map((s) => [s.id, s.student_id]));
  const quizBySession = new Map(sessions.map((s) => [s.id, s.quiz_id]));
  const sessionIds = sessions.map((s) => s.id);

  const steps = await fetchAllPaginated(
    (batch, from, to) =>
      supabaseAdmin
        .from('diagnostic_steps')
        .select('id, session_id, concept_id, verdict, answered_at')
        .in('session_id', batch)
        .order('session_id', { ascending: true })
        .order('step_order', { ascending: true })
        .range(from, to),
    { batches: chunkArray(sessionIds, IN_BATCH_SIZE), context: 'diagnosticEvidence.steps' }
  );

  const events = [];
  for (const step of steps) {
    if (!step.answered_at) continue;
    if (step.verdict !== 'correct' && step.verdict !== 'incorrect') continue; // skip ungraded
    const studentId = studentBySession.get(step.session_id);
    if (!studentId || !step.concept_id) continue;
    events.push({
      event_id: step.id,
      quiz_id: quizBySession.get(step.session_id) ?? null,
      student_id: studentId,
      concept_id: step.concept_id,
      source: 'diagnostic',
      session_id: step.session_id,
      at: step.answered_at,
      correct: step.verdict === 'correct',
      assisted: false,
    });
  }

  return events;
}
