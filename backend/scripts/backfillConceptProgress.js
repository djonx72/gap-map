import { requireSafeRun } from './_guard.js';
import supabaseAdmin from '../lib/supabaseAdmin.js';
import { loadEvents } from '../evidence/index.js';
import { buildSessions, conceptState } from '../services/evidence/evidenceMath.js';
import { fetchAllPaginated, chunkArray, IN_BATCH_SIZE } from '../services/insightsService.js';

requireSafeRun({
  scriptName: 'backfillConceptProgress.js',
  summary: 'Backfills idempotent concept_progress snapshots from quiz, practice, and diagnostic evidence.',
});

const students = await fetchAllPaginated(
  (_batch, from, to) => supabaseAdmin.from('profiles').select('id').eq('role', 'student').order('id').range(from, to),
  { context: 'backfillConceptProgress.students' }
);

let inserted = 0;
const rows = [];
for (const studentBatch of chunkArray(students.map((student) => student.id), 25)) {
  const events = await loadEvents({
    studentIds: studentBatch,
    sources: ['quiz', 'practice', 'diagnostic'],
  });
  const byStudentConcept = new Map();
  for (const event of events) {
    if (!event.event_id || !event.student_id || !event.concept_id || !event.at) continue;
    const key = `${event.student_id}:${event.concept_id}`;
    if (!byStudentConcept.has(key)) byStudentConcept.set(key, []);
    byStudentConcept.get(key).push(event);
  }

  for (const scopedEvents of byStudentConcept.values()) {
    scopedEvents.sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || String(a.event_id).localeCompare(String(b.event_id)));
    const prefix = [];
    for (const event of scopedEvents) {
      prefix.push(event);
      const state = conceptState(buildSessions(prefix));
      if (state.score === null) continue;
      rows.push({
        student_id: event.student_id,
        concept_id: event.concept_id,
        score: Number(state.score.toFixed(4)),
        attempts: state.answers,
        source: event.source,
        source_event_id: event.event_id,
        recorded_at: event.at,
        quiz_id: event.quiz_id ?? null,
        attempt_number: event.attempt_number ?? null,
      });
    }
  }
}

for (const batch of chunkArray(rows, 250)) {
  const { error } = await supabaseAdmin.from('concept_progress')
    .upsert(batch, { onConflict: 'source,source_event_id', ignoreDuplicates: true });
  if (error) throw new Error(`Concept progress backfill failed: ${error.message}`);
  inserted += batch.length;
}

console.log(`Concept progress backfill complete: ${inserted} historical snapshots processed for ${students.length} students.`);
