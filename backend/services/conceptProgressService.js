import supabaseAdmin from '../lib/supabaseAdmin.js';
import { loadEvents } from '../evidence/index.js';
import { buildSessions, conceptState } from './evidence/evidenceMath.js';

/** Persist an idempotent score snapshot after one piece of evidence is saved. */
export async function recordConceptProgress(studentId, conceptId, sourceEventId) {
  if (!studentId || !conceptId || !sourceEventId) return null;
  const events = await loadEvents({
    studentIds: [studentId],
    sources: ['quiz', 'practice', 'diagnostic'],
  });
  const relevant = events.filter((event) => event.student_id === studentId && event.concept_id === conceptId);
  const currentEvent = relevant.find((event) => event.event_id === sourceEventId);
  if (!currentEvent) return null;

  const state = conceptState(buildSessions(relevant));
  if (state.score === null) return null;
  const row = {
    student_id: studentId,
    concept_id: conceptId,
    score: Number(state.score.toFixed(4)),
    attempts: state.answers,
    source: currentEvent.source,
    source_event_id: sourceEventId,
    recorded_at: currentEvent.at || new Date().toISOString(),
    quiz_id: currentEvent.quiz_id ?? null,
    attempt_number: currentEvent.attempt_number ?? null,
  };
  const { data, error } = await supabaseAdmin
    .from('concept_progress')
    .upsert(row, { onConflict: 'source,source_event_id', ignoreDuplicates: true })
    .select('id')
    .maybeSingle();
  if (error) throw error;
  return data ?? row;
}
