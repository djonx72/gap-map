import {
  SOURCE_WEIGHT,
  SESSION_FULL_WEIGHT_ANSWERS,
  EVIDENCE_DECAY,
  CONFIDENCE_FULL_WEIGHT,
  MIN_CONFIDENCE_FOR_LEVEL,
  HINT_CREDIT,
  LEVEL,
  GAP_FROM_BELOW,
  GAP_CLOSED_AT_LEAST,
  TREND_DELTA,
  MIN_MEASUREMENTS,
} from '../../config/engineConstants.js';

export function buildSessions(events) {
  const grouped = new Map();
  for (const event of events || []) {
    if (!event || !event.concept_id || !event.session_id || !(event.source in SOURCE_WEIGHT)) continue;
    const key = JSON.stringify([event.source, event.session_id, event.concept_id]);
    let session = grouped.get(key);
    if (!session) {
      session = { source: event.source, session_id: event.session_id, concept_id: event.concept_id,
        answers: 0, credited_correct: 0, at: null, source_event_id: null };
      grouped.set(key, session);
    }
    session.answers += 1;
    if (event.correct === true) session.credited_correct += event.assisted ? HINT_CREDIT : 1;
    const ts = event.at ? Date.parse(event.at) : NaN;
    if (Number.isFinite(ts) && (!session.at || ts >= Date.parse(session.at))) {
      session.at = event.at;
      session.source_event_id = event.event_id ?? session.source_event_id;
    }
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
  return matching.map((_, i) => {
    const state = conceptState(matching.slice(0, i + 1));
    return { ...state, session_id: matching[i].session_id, at: matching[i].at,
      source: matching[i].source, source_event_id: matching[i].source_event_id ?? null,
      confident: state.confidence >= MIN_CONFIDENCE_FOR_LEVEL };
  });
}

export function gapOutcome(series) {
  const points = (series || []).filter((p) => p.score !== null && p.score !== undefined);
  if (points.length < MIN_MEASUREMENTS) return { outcome: 'insufficient', first: points[0]?.score ?? null, latest: points.at(-1)?.score ?? null, drop: 0 };
  const first = points[0].score, latest = points.at(-1).score;
  if (first >= GAP_FROM_BELOW) return { outcome: 'insufficient', first, latest, drop: Math.max(0, first - latest) };
  if (latest >= GAP_CLOSED_AT_LEAST) return { outcome: 'closed', first, latest, drop: Math.max(0, first - latest) };
  if (latest <= first - TREND_DELTA) return { outcome: 'worsened', first, latest, drop: first - latest };
  if (latest >= first + TREND_DELTA) return { outcome: 'improving', first, latest, drop: Math.max(0, first - latest) };
  return { outcome: 'stayed', first, latest, drop: Math.max(0, first - latest) };
}

export function weeklyClassSeries(studentSessions, conceptId, { now = new Date(), weeks = 26 } = {}) {
  const end = new Date(now);
  const buckets = [];
  for (let i = Math.min(26, weeks) - 1; i >= 0; i--) {
    const at = new Date(end); at.setUTCDate(at.getUTCDate() - i * 7); buckets.push(at);
  }
  return buckets.map((at) => {
    const states = (studentSessions || []).map((sessions) => conceptState(conceptId ? sessions.filter((s) => s.concept_id === conceptId) : sessions, { asOf: at.toISOString() }))
      .filter((state) => state.confidence >= MIN_CONFIDENCE_FOR_LEVEL && state.score !== null);
    return { at: at.toISOString(), score: states.length ? states.reduce((sum, s) => sum + s.score, 0) / states.length : null, students: states.length };
  });
}

export function closedInWindow(studentSeries, since) {
  const start = new Date(since).toISOString();
  let count = 0;
  const byStudent = Array.isArray(studentSeries) ? studentSeries : Object.values(studentSeries || {});
  for (const byConcept of byStudent) for (const series of Object.values(byConcept || {})) {
    const before = series.filter((p) => p.at < start).at(-1);
    const latest = series.at(-1);
    if (before?.score < GAP_FROM_BELOW && latest?.score >= GAP_CLOSED_AT_LEAST) count++;
  }
  return count;
}

export function trendingDown(studentSeries, students = [], conceptNames = new Map()) {
  const byStudent = new Map((students || []).map((s) => [s.student_id ?? s.id, s]));
  const worstByStudent = new Map();
  for (const [studentId, concepts] of Object.entries(studentSeries || {})) for (const [conceptId, series] of Object.entries(concepts || {})) {
    const result = gapOutcome(series);
    if (result.outcome === 'worsened') {
      const row = { student_id: studentId, full_name: byStudent.get(studentId)?.full_name ?? null,
        concept: conceptNames.get?.(conceptId) ?? conceptNames[conceptId] ?? conceptId, drop: Number(result.drop.toFixed(4)) };
      if (!worstByStudent.has(studentId) || row.drop > worstByStudent.get(studentId).drop) worstByStudent.set(studentId, row);
    }
  }
  const rows = [...worstByStudent.values()];
  return rows.sort((a, b) => b.drop - a.drop || String(a.full_name).localeCompare(String(b.full_name))).slice(0, 10);
}
