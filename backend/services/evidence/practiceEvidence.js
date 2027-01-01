import supabaseAdmin from '../../lib/supabaseAdmin.js';

export async function loadPracticeEvents({ studentIds, classId = null }) {
  if (classId) return [];
  const ids = [...new Set((studentIds || []).filter(Boolean))];
  if (!ids.length) return [];
  const { data: sessions, error: se } = await supabaseAdmin.from('practice_sessions')
    .select('id, student_id, concept_id').in('student_id', ids);
  if (se) throw se;
  const byId = new Map((sessions || []).map((s) => [s.id, s]));
  if (!byId.size) return [];
  const { data: answers, error: ae } = await supabaseAdmin.from('practice_answers')
    .select('id, session_id, verdict, hint_used, answered_at').in('session_id', [...byId.keys()]);
  if (ae) throw ae;
  return (answers || []).filter((a) => a.answered_at && ['correct', 'incorrect'].includes(a.verdict)).map((a) => {
    const s = byId.get(a.session_id);
    return { event_id: a.id, student_id: s.student_id, concept_id: s.concept_id, source: 'practice', session_id: s.id,
      at: a.answered_at, correct: a.verdict === 'correct', assisted: a.verdict === 'correct' && a.hint_used };
  });
}
