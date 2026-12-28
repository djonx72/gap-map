import { DIAG_MAX_DEPTH, DIAG_MAX_PER_LEVEL, DIAG_MAX_QUESTIONS } from '../../config/engineConstants.js';

const scoreFor = (state, id) => {
  const score = state.scoreOf?.[id];
  return typeof score === 'number' && Number.isFinite(score) ? score : 0.45;
};
const nameFor = (state, id) => String(state.names?.[id] ?? id);

export function createSession({ originConceptId, prerequisitesOf = {}, scoreOf = {}, names = {} }) {
  const state = {
    originConceptId,
    prerequisitesOf: structuredClone(prerequisitesOf),
    scoreOf: structuredClone(scoreOf),
    names: structuredClone(names),
    frontier: [],
    asked: [],
    path: [],
    expanded: [],
    budgetEnded: false,
    pendingTarget: null,
  };
  const seen = new Set([originConceptId]);
  state.frontier = (state.prerequisitesOf[originConceptId] ?? []).filter((id) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  }).map((conceptId) => ({ conceptId, depth: 1 }))
    .sort((a, b) => scoreFor(state, a.conceptId) - scoreFor(state, b.conceptId)
      || nameFor(state, a.conceptId).localeCompare(nameFor(state, b.conceptId))
      || String(a.conceptId).localeCompare(String(b.conceptId)))
    .slice(0, DIAG_MAX_PER_LEVEL);
  return state;
}

export function nextTarget(state) {
  if (state.asked.length >= DIAG_MAX_QUESTIONS) return null;
  if (state.pendingTarget) return { ...state.pendingTarget, difficulty: 'easy' };
  while (state.frontier.length) {
    const depth = Math.min(...state.frontier.map((item) => item.depth));
    const level = state.frontier.filter((item) => item.depth === depth)
      .sort((a, b) => scoreFor(state, a.conceptId) - scoreFor(state, b.conceptId)
        || nameFor(state, a.conceptId).localeCompare(nameFor(state, b.conceptId))
        || String(a.conceptId).localeCompare(String(b.conceptId)));
    const target = level.shift();
    state.frontier = [...state.frontier.filter((item) => item.depth !== depth), ...level];
    if (!state.asked.includes(target.conceptId)) {
      state.pendingTarget = target;
      return { ...target, difficulty: 'easy' };
    }
  }
  return null;
}

export function applyResult(state, conceptId, verdict) {
  if (!['correct', 'incorrect', 'ungraded'].includes(verdict)) throw new TypeError(`Invalid diagnostic verdict: ${verdict}`);
  if (state.asked.includes(conceptId)) throw new Error(`Concept already asked: ${conceptId}`);
  const target = state.pendingTarget?.conceptId === conceptId ? state.pendingTarget : null;
  if (!target) throw new Error(`Concept is not the current frontier: ${conceptId}`);
  state.pendingTarget = null;
  state.asked.push(conceptId);
  state.path.push({ concept_id: conceptId, depth: target.depth, verdict });
  if (verdict === 'incorrect' && target.depth < DIAG_MAX_DEPTH) {
    state.expanded.push(conceptId);
    const seen = new Set([state.originConceptId, ...state.asked, ...state.frontier.map((item) => item.conceptId)]);
    const candidates = (state.prerequisitesOf[conceptId] ?? []).filter((id) => !seen.has(id));
    const ordered = candidates.map((id) => ({ conceptId: id, depth: target.depth + 1 }))
      .sort((a, b) => scoreFor(state, a.conceptId) - scoreFor(state, b.conceptId)
        || nameFor(state, a.conceptId).localeCompare(nameFor(state, b.conceptId))
        || String(a.conceptId).localeCompare(String(b.conceptId)))
      .slice(0, DIAG_MAX_PER_LEVEL);
    state.frontier.push(...ordered);
  }
  if (state.asked.length >= DIAG_MAX_QUESTIONS && state.frontier.length) state.budgetEnded = true;
  return state;
}

export function conclude(state) {
  const failed = state.path.filter((item) => item.verdict === 'incorrect');
  const passed = state.path.filter((item) => item.verdict === 'correct');
  const inconclusive = state.path.filter((item) => item.verdict === 'ungraded');
  const eligible = failed.filter((item) => {
    const askedPrereqs = state.path.filter((candidate) => (state.prerequisitesOf[item.concept_id] ?? []).includes(candidate.concept_id));
    return !askedPrereqs.some((candidate) => candidate.verdict === 'incorrect');
  }).sort((a, b) => b.depth - a.depth || scoreFor(state, a.concept_id) - scoreFor(state, b.concept_id)
    || nameFor(state, a.concept_id).localeCompare(nameFor(state, b.concept_id)));
  const threshold = eligible[0] ?? null;
  const partial = state.budgetEnded && failed.some((item) => {
    if (item.depth >= DIAG_MAX_DEPTH) return false;
    const prereqs = state.prerequisitesOf[item.concept_id] ?? [];
    return prereqs.some((id) => !state.asked.includes(id));
  });
  return {
    status: threshold ? 'found_prerequisite' : passed.length ? 'origin_itself' : 'inconclusive',
    threshold_concept_id: threshold?.concept_id ?? null,
    partial,
    failed_ids: failed.map((item) => item.concept_id),
    passed_ids: passed.map((item) => item.concept_id),
    inconclusive_ids: inconclusive.map((item) => item.concept_id),
    also_shaky_ids: eligible.slice(1).map((item) => item.concept_id),
    path: structuredClone(state.path),
  };
}
