// backend/services/diagnostics/diagnosticService.js
// Student-facing prerequisite diagnostic sessions + teacher additive insights helper.

import supabaseAdmin from '../../lib/supabaseAdmin.js';
import { activeClassesQuery, activeQuizzesQuery, activeQuestionsQuery, getActiveQuizById } from '../activeRecords.js';
import { isUsableAnalysis } from '../insightsCalculations.js';
import { buildSessions, conceptState } from '../evidence/evidenceMath.js';
import { loadQuizEvents } from '../evidence/quizEvidence.js';
import { ensureItems, gradeItemAnswer, toStudentItem, recordServed, recordResult } from '../itemPoolService.js';
import { createSession, nextTarget, applyResult, conclude } from './diagnosticEngine.js';
import { AiBusyError, AiUnavailableError } from '../../ai/guard/aiErrors.js';
import { DIAG_MAX_OFFERED, DIAG_MAX_QUESTIONS, DIAG_SESSIONS_PER_DAY } from '../../config/engineConstants.js';
import { recordConceptProgress } from '../conceptProgressService.js';

function makeError(statusCode, publicMessage, internalMessage) {
  const err = new Error(internalMessage || publicMessage);
  err.statusCode = statusCode;
  err.publicMessage = publicMessage;
  return err;
}

function startOfUtcDayIso() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

function isAiUnavailable(err) {
  return err instanceof AiBusyError || err instanceof AiUnavailableError || err?.statusCode === 503;
}

async function verifyActiveQuizAndEnrollment(quizId, studentId) {
  const { data: quiz, error: quizErr } = await getActiveQuizById(
    quizId,
    'id, class_id, title, status, followups_enabled'
  );
  if (quizErr) {
    console.error('[diagnosticService.verifyQuiz] DB error:', quizErr.message);
    throw makeError(500, 'Unable to load quiz right now.');
  }
  if (!quiz || !['published', 'closed'].includes(quiz.status)) {
    throw makeError(404, 'Quiz not found.');
  }

  const { data: cls, error: clsErr } = await activeClassesQuery('id, subject')
    .eq('id', quiz.class_id)
    .maybeSingle();
  if (clsErr) {
    console.error('[diagnosticService.verifyClass] DB error:', clsErr.message);
    throw makeError(500, 'Unable to load class right now.');
  }
  if (!cls) {
    throw makeError(404, 'Quiz not found.');
  }

  const { data: enrollment, error: enrErr } = await supabaseAdmin
    .from('class_enrollments')
    .select('id')
    .eq('class_id', cls.id)
    .eq('student_id', studentId)
    .maybeSingle();
  if (enrErr) {
    console.error('[diagnosticService.verifyEnrollment] DB error:', enrErr.message);
    throw makeError(500, 'Unable to verify enrollment right now.');
  }
  if (!enrollment) {
    throw makeError(403, 'You are not enrolled in this class.');
  }

  return { quiz, cls };
}

async function loadConceptGraph() {
  const [{ data: concepts, error: cErr }, { data: edges, error: eErr }] = await Promise.all([
    supabaseAdmin.from('concepts').select('id, name, subject'),
    supabaseAdmin.from('concept_prerequisites').select('concept_id, prerequisite_id'),
  ]);
  if (cErr || eErr) {
    console.error('[diagnosticService.loadConceptGraph] DB error:', cErr?.message || eErr?.message);
    throw makeError(500, 'Unable to load concept graph right now.');
  }

  const names = {};
  const byId = new Map();
  for (const c of concepts || []) {
    names[c.id] = c.name;
    byId.set(c.id, c);
  }

  const prerequisitesOf = {};
  for (const edge of edges || []) {
    if (!prerequisitesOf[edge.concept_id]) prerequisitesOf[edge.concept_id] = [];
    prerequisitesOf[edge.concept_id].push(edge.prerequisite_id);
  }

  return { names, byId, prerequisitesOf };
}

async function computeProfileScores(studentId) {
  const events = await loadQuizEvents({ studentIds: [studentId], classId: null, attemptMode: 'all' });
  const sessions = buildSessions(events);
  const byConcept = new Map();
  for (const s of sessions) {
    if (!byConcept.has(s.concept_id)) byConcept.set(s.concept_id, []);
    byConcept.get(s.concept_id).push(s);
  }
  const scoreOf = {};
  for (const [conceptId, conceptSessions] of byConcept.entries()) {
    const state = conceptState(conceptSessions);
    if (state.score !== null) scoreOf[conceptId] = state.score;
  }
  return scoreOf;
}

async function findEligibleOriginsForQuiz(studentId, quizId, graph) {
  const { data: subs, error: subErr } = await supabaseAdmin
    .from('submissions')
    .select('id, question_id, attempt_number')
    .eq('quiz_id', quizId)
    .eq('student_id', studentId);

  if (subErr) {
    console.error('[diagnosticService.findEligibleOrigins] subs error:', subErr.message);
    throw makeError(500, 'Unable to check quiz submissions right now.');
  }
  if (!subs || subs.length === 0) return { latestAttempt: 0, origins: [] };

  const latestAttempt = Math.max(...subs.map((s) => s.attempt_number ?? 1));
  const latestSubs = subs.filter((s) => (s.attempt_number ?? 1) === latestAttempt);
  const subIds = latestSubs.map((s) => s.id);
  const qIds = [...new Set(latestSubs.map((s) => s.question_id).filter(Boolean))];

  const [{ data: analyses, error: aErr }, { data: questions, error: qErr }] = await Promise.all([
    supabaseAdmin
      .from('ai_analyses')
      .select('submission_id, is_correct, root_gap, confidence_score, concept_id')
      .in('submission_id', subIds),
    activeQuestionsQuery('id, concept_id').in('id', qIds),
  ]);

  if (aErr || qErr) {
    console.error('[diagnosticService.findEligibleOrigins] lookup error:', aErr?.message || qErr?.message);
    throw makeError(500, 'Unable to inspect quiz analyses right now.');
  }

  const analysisBySubId = new Map((analyses || []).map((a) => [a.submission_id, a]));
  const questionById = new Map((questions || []).map((q) => [q.id, q]));

  const wrongCountByConcept = new Map();
  for (const sub of latestSubs) {
    const analysis = analysisBySubId.get(sub.id);
    if (!isUsableAnalysis(analysis)) continue;
    if (analysis.is_correct !== false) continue;
    const effectiveConceptId = analysis.concept_id ?? questionById.get(sub.question_id)?.concept_id ?? null;
    if (!effectiveConceptId) continue;
    const prereqs = graph.prerequisitesOf[effectiveConceptId] || [];
    if (prereqs.length === 0) continue; // must have prerequisites
    wrongCountByConcept.set(effectiveConceptId, (wrongCountByConcept.get(effectiveConceptId) || 0) + 1);
  }

  if (wrongCountByConcept.size === 0) {
    return { latestAttempt, origins: [] };
  }

  const scoreOf = await computeProfileScores(studentId);
  const origins = [...wrongCountByConcept.entries()]
    .map(([concept_id, wrong_count]) => ({
      concept_id,
      name: graph.names[concept_id] ?? 'Concept',
      wrong_count,
      _score: typeof scoreOf[concept_id] === 'number' ? scoreOf[concept_id] : 0.45,
    }))
    .sort((a, b) => b.wrong_count - a.wrong_count || a._score - b._score || a.name.localeCompare(b.name))
    .slice(0, DIAG_MAX_OFFERED)
    .map(({ _score, ...rest }) => rest);

  return { latestAttempt, origins, scoreOf };
}

function buildConclusionPayload(rawConclusion, namesMap) {
  const thresholdId = rawConclusion.threshold_concept_id ?? null;
  const thresholdName = thresholdId ? (namesMap[thresholdId] ?? null) : null;
  const alsoShakyIds = Array.isArray(rawConclusion.also_shaky_ids) ? rawConclusion.also_shaky_ids : [];
  const alsoShakyNames = alsoShakyIds.map((id) => namesMap[id]).filter(Boolean);

  let headline;
  if (rawConclusion.status === 'found_prerequisite' && thresholdName) {
    headline = rawConclusion.partial
      ? `We found a likely foundation gap in ${thresholdName}. We ran out of questions before checking deeper.`
      : `Your challenge seems to start with ${thresholdName}.`;
  } else if (rawConclusion.status === 'origin_itself') {
    headline = 'Your foundation concepts look solid — the difficulty is in this topic itself.';
  } else {
    headline = "We couldn't pinpoint a single foundation gap right now.";
  }

  return {
    status: rawConclusion.status,
    headline,
    threshold_concept_id: thresholdId,
    threshold_concept_name: thresholdName,
    also_shaky_ids: alsoShakyIds,
    also_shaky_names: alsoShakyNames,
    partial: Boolean(rawConclusion.partial),
  };
}

function shortConclusionSummary(conclusion) {
  if (!conclusion) return null;
  return {
    status: conclusion.status,
    headline: conclusion.headline,
    threshold_concept_id: conclusion.threshold_concept_id ?? null,
    threshold_concept_name: conclusion.threshold_concept_name ?? null,
    partial: Boolean(conclusion.partial),
  };
}

/**
 * Finds the next target concept that has an available verified item in the pool.
 * Generation failures (non-503) skip that concept as inconclusive ('ungraded').
 * AiBusyError / AiUnavailableError propagate as 503.
 */
async function resolveNextServableTarget(state) {
  while (true) {
    const target = nextTarget(state);
    if (!target) return null;

    let items = [];
    try {
      items = await ensureItems(target.conceptId, { difficulty: 'easy', count: 1 });
    } catch (err) {
      if (isAiUnavailable(err)) throw err;
      console.error('[diagnosticService.resolveNextServableTarget] pool error:', err?.message || err);
      items = [];
    }

    if (items && items.length > 0) {
      return { target, item: items[0] };
    }

    // No servable item available -> record inconclusive and continue
    applyResult(state, target.conceptId, 'ungraded');
  }
}

export async function getAvailableDiagnostics(studentId, quizId) {
  const { quiz } = await verifyActiveQuizAndEnrollment(quizId, studentId);
  if (quiz.followups_enabled === false) {
    return { quiz_id: quizId, followups_enabled: false, origins: [] };
  }

  const graph = await loadConceptGraph();
  const { latestAttempt, origins } = await findEligibleOriginsForQuiz(studentId, quizId, graph);
  if (origins.length === 0) {
    return { quiz_id: quizId, followups_enabled: true, origins: [] };
  }

  const { data: existingSessions, error: sErr } = await supabaseAdmin
    .from('diagnostic_sessions')
    .select('id, origin_concept_id, status, conclusion')
    .eq('student_id', studentId)
    .eq('quiz_id', quizId)
    .eq('attempt_number', latestAttempt);

  if (sErr) {
    console.error('[diagnosticService.getAvailableDiagnostics] sessions error:', sErr.message);
    throw makeError(500, 'Unable to load diagnostic status right now.');
  }

  const byOrigin = new Map((existingSessions || []).map((s) => [s.origin_concept_id, s]));
  return {
    quiz_id: quizId,
    followups_enabled: true,
    attempt_number: latestAttempt,
    origins: origins.map((o) => {
      const existing = byOrigin.get(o.concept_id);
      return {
        concept_id: o.concept_id,
        name: o.name,
        wrong_count: o.wrong_count,
        session_status: existing ? existing.status : 'none',
        session_id: existing ? existing.id : null,
        conclusion: existing?.status === 'finished' ? shortConclusionSummary(existing.conclusion) : null,
      };
    }),
  };
}

async function formatSessionResponse(session) {
  const { data: steps, error } = await supabaseAdmin
    .from('diagnostic_steps')
    .select('step_order, concept_id, question, verdict, answered_at')
    .eq('session_id', session.id)
    .order('step_order', { ascending: true });

  if (error) {
    console.error('[diagnosticService.formatSessionResponse] steps error:', error.message);
    throw makeError(500, 'Unable to load diagnostic progress.');
  }

  const list = steps || [];
  const answeredCount = list.filter((s) => s.answered_at !== null).length;
  const current = list.find((s) => s.answered_at === null) || null;
  const names = session.state?.names || {};

  if (session.status === 'finished') {
    return {
      session_id: session.id,
      status: 'finished',
      progress: { answered: answeredCount, max: DIAG_MAX_QUESTIONS },
      conclusion: session.conclusion,
    };
  }

  return {
    session_id: session.id,
    status: 'active',
    progress: { answered: answeredCount, max: DIAG_MAX_QUESTIONS },
    step: current
      ? {
          step_order: current.step_order,
          concept_id: current.concept_id,
          concept_name: names[current.concept_id] ?? 'Concept',
          question: current.question,
        }
      : null,
  };
}

export async function startDiagnostic(studentId, { quiz_id, concept_id }) {
  const { quiz } = await verifyActiveQuizAndEnrollment(quiz_id, studentId);
  if (quiz.followups_enabled === false) {
    throw makeError(400, 'Follow-up diagnostics are disabled for this quiz.');
  }

  const graph = await loadConceptGraph();
  const { latestAttempt, origins, scoreOf } = await findEligibleOriginsForQuiz(studentId, quiz_id, graph);
  if (!origins.some((o) => o.concept_id === concept_id)) {
    throw makeError(400, 'This concept is not eligible for a diagnostic follow-up on this quiz.');
  }

  // Resume existing session if one already exists for (student, quiz, attempt, origin)
  const { data: existing, error: existingErr } = await supabaseAdmin
    .from('diagnostic_sessions')
    .select('*')
    .eq('student_id', studentId)
    .eq('quiz_id', quiz_id)
    .eq('attempt_number', latestAttempt)
    .eq('origin_concept_id', concept_id)
    .maybeSingle();

  if (existingErr) {
    console.error('[diagnosticService.startDiagnostic] existing lookup error:', existingErr.message);
    throw makeError(500, 'Unable to start diagnostic right now.');
  }
  if (existing) {
    return formatSessionResponse(existing);
  }

  // Enforce daily cap
  const dayStart = startOfUtcDayIso();
  const { data: todaySessions, error: capErr } = await supabaseAdmin
    .from('diagnostic_sessions')
    .select('id')
    .eq('student_id', studentId)
    .gte('created_at', dayStart);

  if (capErr) {
    console.error('[diagnosticService.startDiagnostic] cap check error:', capErr.message);
    throw makeError(500, 'Unable to check daily limit right now.');
  }
  if ((todaySessions || []).length >= DIAG_SESSIONS_PER_DAY) {
    throw makeError(429, `You have reached today's limit of ${DIAG_SESSIONS_PER_DAY} diagnostic sessions. Try again tomorrow.`);
  }

  const state = createSession({
    originConceptId: concept_id,
    prerequisitesOf: graph.prerequisitesOf,
    scoreOf: scoreOf || {},
    names: graph.names,
  });

  const resolved = await resolveNextServableTarget(state);

  if (!resolved) {
    const rawConclusion = conclude(state);
    const conclusion = buildConclusionPayload(rawConclusion, graph.names);
    const { data: inserted, error: insErr } = await supabaseAdmin
      .from('diagnostic_sessions')
      .insert([{
        student_id: studentId,
        quiz_id,
        attempt_number: latestAttempt,
        origin_concept_id: concept_id,
        status: 'finished',
        state,
        conclusion,
        resolved_concept_id: conclusion.threshold_concept_id,
        question_count: 0,
        finished_at: new Date().toISOString(),
      }])
      .select('*')
      .single();

    if (insErr) {
      console.error('[diagnosticService.startDiagnostic] finished insert error:', insErr.message);
      throw makeError(500, 'Unable to start diagnostic right now.');
    }
    return formatSessionResponse(inserted);
  }

  const { target, item } = resolved;
  const studentQuestion = toStudentItem(item);

  const { data: session, error: insErr } = await supabaseAdmin
    .from('diagnostic_sessions')
    .insert([{
      student_id: studentId,
      quiz_id,
      attempt_number: latestAttempt,
      origin_concept_id: concept_id,
      status: 'active',
      state,
      question_count: 1,
    }])
    .select('*')
    .single();

  if (insErr) {
    console.error('[diagnosticService.startDiagnostic] session insert error:', insErr.message);
    throw makeError(500, 'Unable to start diagnostic right now.');
  }

  const { error: stepErr } = await supabaseAdmin
    .from('diagnostic_steps')
    .insert([{
      session_id: session.id,
      step_order: 1,
      concept_id: target.conceptId,
      item_id: item.id,
      question: studentQuestion,
    }]);

  if (stepErr) {
    console.error('[diagnosticService.startDiagnostic] step insert error:', stepErr.message);
    throw makeError(500, 'Unable to start diagnostic right now.');
  }

  await recordServed(item.id);
  return formatSessionResponse(session);
}

async function loadOwnedActiveSessionOr404(sessionId, studentId) {
  const { data: session, error } = await supabaseAdmin
    .from('diagnostic_sessions')
    .select('*')
    .eq('id', sessionId)
    .eq('student_id', studentId)
    .maybeSingle();

  if (error) {
    console.error('[diagnosticService.loadSession] DB error:', error.message);
    throw makeError(500, 'Unable to load diagnostic session.');
  }
  if (!session) {
    throw makeError(404, 'Diagnostic session not found.');
  }

  // Soft-deleted quiz or class -> 404
  const { data: quiz } = await getActiveQuizById(session.quiz_id, 'id, class_id');
  if (!quiz) throw makeError(404, 'Diagnostic session not found.');
  const { data: cls } = await activeClassesQuery('id').eq('id', quiz.class_id).maybeSingle();
  if (!cls) throw makeError(404, 'Diagnostic session not found.');

  return session;
}

export async function getDiagnostic(studentId, sessionId) {
  const session = await loadOwnedActiveSessionOr404(sessionId, studentId);
  return formatSessionResponse(session);
}

export async function answerDiagnostic(studentId, sessionId, { step_order, answer }) {
  const session = await loadOwnedActiveSessionOr404(sessionId, studentId);

  const { data: steps, error: stepsErr } = await supabaseAdmin
    .from('diagnostic_steps')
    .select('*')
    .eq('session_id', session.id)
    .order('step_order', { ascending: true });

  if (stepsErr) {
    console.error('[diagnosticService.answerDiagnostic] steps error:', stepsErr.message);
    throw makeError(500, 'Unable to load diagnostic step.');
  }

  const step = (steps || []).find((s) => s.step_order === step_order);
  if (!step) {
    throw makeError(409, 'Step order does not match the current diagnostic question.');
  }

  // Idempotent repeat for an already-answered step
  if (step.answered_at !== null) {
    const resp = await formatSessionResponse(session);
    return {
      ...resp,
      step_result: { step_order: step.step_order, verdict: step.verdict },
    };
  }

  if (session.status !== 'active') {
    throw makeError(409, 'This diagnostic session is already finished.');
  }

  // Ensure step_order is the current pending step
  const pendingStep = (steps || []).find((s) => s.answered_at === null);
  if (!pendingStep || pendingStep.step_order !== step_order) {
    throw makeError(409, 'Step order does not match the current diagnostic question.');
  }

  let verdict = 'ungraded';
  if (step.item_id) {
    const { data: item } = await supabaseAdmin
      .from('concept_items')
      .select('*')
      .eq('id', step.item_id)
      .maybeSingle();

    if (item) {
      const graded = await gradeItemAnswer(item, answer);
      verdict = graded.verdict;
      if (verdict === 'correct') {
        await recordResult(item.id, true);
      }
    }
  }

  const answeredAt = new Date().toISOString();
  const { error: updStepErr } = await supabaseAdmin
    .from('diagnostic_steps')
    .update({
      student_answer: String(answer ?? ''),
      verdict,
      answered_at: answeredAt,
    })
    .eq('id', step.id);

  if (updStepErr) {
    console.error('[diagnosticService.answerDiagnostic] step update error:', updStepErr.message);
    throw makeError(500, 'Unable to save your answer right now.');
  }
  try { await recordConceptProgress(studentId, step.concept_id, step.id); }
  catch (progressError) { console.error('[diagnosticService.answerDiagnostic] Snapshot write failed:', progressError?.message || progressError); }

  const state = structuredClone(session.state);
  applyResult(state, step.concept_id, verdict);

  const resolved = await resolveNextServableTarget(state);

  if (!resolved) {
    const rawConclusion = conclude(state);
    const conclusion = buildConclusionPayload(rawConclusion, state.names || {});
    const { data: updatedSession, error: updErr } = await supabaseAdmin
      .from('diagnostic_sessions')
      .update({
        status: 'finished',
        state,
        conclusion,
        resolved_concept_id: conclusion.threshold_concept_id,
        finished_at: new Date().toISOString(),
      })
      .eq('id', session.id)
      .select('*')
      .single();

    if (updErr) {
      console.error('[diagnosticService.answerDiagnostic] finish update error:', updErr.message);
      throw makeError(500, 'Unable to finish diagnostic session.');
    }

    const resp = await formatSessionResponse(updatedSession);
    return {
      ...resp,
      step_result: { step_order, verdict },
    };
  }

  const { target, item } = resolved;
  const nextOrder = step_order + 1;
  const { error: nextStepErr } = await supabaseAdmin
    .from('diagnostic_steps')
    .insert([{
      session_id: session.id,
      step_order: nextOrder,
      concept_id: target.conceptId,
      item_id: item.id,
      question: toStudentItem(item),
    }]);

  if (nextStepErr) {
    console.error('[diagnosticService.answerDiagnostic] next step insert error:', nextStepErr.message);
    throw makeError(500, 'Unable to advance diagnostic session.');
  }

  await recordServed(item.id);

  const { data: updatedSession, error: updErr } = await supabaseAdmin
    .from('diagnostic_sessions')
    .update({
      state,
      question_count: nextOrder,
    })
    .eq('id', session.id)
    .select('*')
    .single();

  if (updErr) {
    console.error('[diagnosticService.answerDiagnostic] session update error:', updErr.message);
    throw makeError(500, 'Unable to update diagnostic session.');
  }

  const resp = await formatSessionResponse(updatedSession);
  return {
    ...resp,
    step_result: { step_order, verdict },
  };
}

/**
 * Teacher-only additive helper for GET /insights/:classId/students/:studentId.
 */
export async function getStudentDiagnosticsForClass(classId, studentId) {
  const { data: quizzes, error: qErr } = await activeQuizzesQuery('id')
    .eq('class_id', classId);
  if (qErr || !quizzes?.length) return [];

  const quizIds = quizzes.map((q) => q.id);
  const { data: sessions, error: sErr } = await supabaseAdmin
    .from('diagnostic_sessions')
    .select('id, quiz_id, origin_concept_id, status, conclusion, resolved_concept_id, finished_at, state')
    .eq('student_id', studentId)
    .in('quiz_id', quizIds)
    .order('created_at', { ascending: false });

  if (sErr || !sessions?.length) return [];

  const sessionIds = sessions.map((s) => s.id);
  const { data: steps } = await supabaseAdmin
    .from('diagnostic_steps')
    .select('session_id, step_order, concept_id, verdict, answered_at')
    .in('session_id', sessionIds)
    .order('step_order', { ascending: true });

  const stepsBySession = new Map();
  for (const step of steps || []) {
    if (!step.answered_at) continue;
    if (!stepsBySession.has(step.session_id)) stepsBySession.set(step.session_id, []);
    stepsBySession.get(step.session_id).push(step);
  }

  return sessions.map((s) => {
    const names = s.state?.names || {};
    const path = (stepsBySession.get(s.id) || []).map((st) => ({
      concept: names[st.concept_id] ?? st.concept_id,
      verdict: st.verdict,
    }));
    return {
      id: s.id,
      quiz_id: s.quiz_id,
      origin_concept: names[s.origin_concept_id] ?? s.origin_concept_id,
      threshold_concept: s.resolved_concept_id ? (names[s.resolved_concept_id] ?? s.resolved_concept_id) : null,
      status: s.conclusion?.status ?? s.status,
      finished_at: s.finished_at ?? null,
      path,
    };
  });
}

/**
 * Returns the latest discovered threshold concept name per (student_id, origin_concept_id)
 * for finished diagnostic sessions originating from active quizzes in `classId`.
 *
 * @param {string} classId
 * @param {{ quizId?: string|null }} [options]
 * @returns {Promise<Record<string, Record<string, string>>>}
 */
export async function getClassDiagnosticThresholds(classId, { quizId = null } = {}) {
  let quizQuery = activeQuizzesQuery('id').eq('class_id', classId);
  if (quizId) {
    quizQuery = quizQuery.eq('id', quizId);
  }
  const { data: quizzes, error: qErr } = await quizQuery;
  if (qErr || !quizzes?.length) return {};

  const quizIds = quizzes.map((q) => q.id);
  const { data: sessions, error: sErr } = await supabaseAdmin
    .from('diagnostic_sessions')
    .select('student_id, origin_concept_id, resolved_concept_id, finished_at, state')
    .in('quiz_id', quizIds)
    .eq('status', 'finished')
    .order('finished_at', { ascending: false });

  if (sErr || !sessions?.length) return {};

  const result = {};
  for (const s of sessions) {
    if (!s.student_id || !s.origin_concept_id || !s.resolved_concept_id) continue;
    if (!result[s.student_id]) result[s.student_id] = {};
    // Keep the most recent finished session for each (student, origin concept)
    if (result[s.student_id][s.origin_concept_id]) continue;
    const names = s.state?.names || {};
    result[s.student_id][s.origin_concept_id] =
      names[s.resolved_concept_id] ?? s.resolved_concept_id;
  }
  return result;
}
