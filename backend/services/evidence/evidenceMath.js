import {
  SOURCE_WEIGHT,
  SESSION_FULL_WEIGHT_ANSWERS,
  EVIDENCE_DECAY,
  CONFIDENCE_FULL_WEIGHT,
  MIN_CONFIDENCE_FOR_LEVEL,
  HINT_CREDIT,
  LEVEL,
} from '../../config/engineConstants.js';

export function buildSessions(events) {
  const grouped = new Map();
  for (const event of events || []) {
    if (!event || !event.concept_id || !event.session_id || !(event.source in SOURCE_WEIGHT)) continue;
    const key = JSON.stringify([event.source, event.session_id, event.concept_id]);
    let session = grouped.get(key);
    if (!session) {
      session = { source: event.source, session_id: event.session_id, concept_id: event.concept_id,
        answers: 0, credited_correct: 0, at: null };
      grouped.set(key, session);
    }
    session.answers += 1;
    if (event.correct === true) session.credited_correct += event.assisted ? HINT_CREDIT : 1;
    const ts = event.at ? Date.parse(event.at) : NaN;
    if (Number.isFinite(ts) && (!session.at || ts > Date.parse(session.at))) session.at = event.at;
  }
  return [...grouped.values()].sort((a, b) => {
    const ta = Date.parse(a.at) || 0, tb = Date.parse(b.at) || 0;
    return ta - tb || String(a.session_id).localeCompare(String(b.session_id)) || a.concept_id.localeCompare(b.concept_id);
  });
}

export function conceptState(sessions, { asOf } = {}) {
  const cutoff = asOf === undefined ? Infinity : Date.parse(asOf);
  const eligible = (sessions || []).filter((s) => asOf === undefined || (Number.isFinite(Date.parse(s.at)) && Date.parse(s.at) <= cutoff))
    .slice().sort((a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0) || String(a.session_id).localeCompare(String(b.session_id)));
  let weighted = 0, weights = 0, evidence_weight = 0, answers = 0;
  eligible.forEach((s, index) => {
    const base = (SOURCE_WEIGHT[s.source] || 0) * Math.min(1, s.answers / SESSION_FULL_WEIGHT_ANSWERS);
    evidence_weight += base; answers += s.answers;
    const w = base * EVIDENCE_DECAY ** (eligible.length - index - 1);
    weighted += (s.answers ? s.credited_correct / s.answers : 0) * w;
    weights += w;
  });
  const score = weights ? weighted / weights : null;
  const confidence = Math.min(1, evidence_weight / CONFIDENCE_FULL_WEIGHT);
  const level = score === null || confidence < MIN_CONFIDENCE_FOR_LEVEL ? 'not_enough_data'
    : score >= LEVEL.strong ? 'strong' : score >= LEVEL.developing ? 'developing' : 'gap';
  const latest = eligible.reduce((v, s) => !v || (Date.parse(s.at) || 0) > (Date.parse(v.at) || 0) ? s : v, null);
  return { score, evidence_weight, confidence, level, answers, sessions_count: eligible.length, last_at: latest?.at ?? null };
}

export function measurementSeries(sessions, conceptId) {
  const matching = (sessions || []).filter((s) => s.concept_id === conceptId).slice()
    .sort((a, b) => (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0) || String(a.session_id).localeCompare(String(b.session_id)));
  return matching.map((_, i) => ({ ...conceptState(matching.slice(0, i + 1)), session_id: matching[i].session_id, at: matching[i].at }));
}
