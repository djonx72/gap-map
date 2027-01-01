import pLimit from 'p-limit';
import supabaseAdmin from '../lib/supabaseAdmin.js';
import { analyseAnswer } from '../ai/analyseAnswer.js';
import { updateStudentProfile } from '../services/studentProfileService.js';
import { recordConceptProgress } from '../services/conceptProgressService.js';
import { isUsableAnalysis } from '../services/insightsCalculations.js';
import { sendOperationalAlert } from '../lib/alerting.js';
import {
  resolveConceptSubject,
  loadConceptContext,
} from '../services/conceptService.js';
import { getAiHealth } from '../ai/providers/index.js';
import { createTokenBucket } from '../ai/guard/tokenBucket.js';
import {
  createCircuitBreaker,
  CONFIG_ERROR_STATUSES,
} from '../ai/guard/circuitBreaker.js';

const DEFAULT_CONCURRENCY = 5;
const MIN_CONCURRENCY = 1;
const MAX_CONCURRENCY = 10;
const DEFAULT_POLL_INTERVAL_MS = 2000;
const IDLE_POLL_INTERVAL_MS = 10000;
const DEFAULT_MAX_ATTEMPTS = 3;
const RECOVERY_INTERVAL_MS = 60_000;
const CLASS_CONCEPT_CACHE_TTL_MS = 60_000;
const STUCK_LOCK_MS = 2 * 60 * 1000;
const DEFAULT_SHUTDOWN_TIMEOUT_MS = 25_000;

const DEFAULT_RATE_LIMIT_DELAY_SEC = 60;
const MAX_RATE_LIMIT_DELAY_SEC = 60 * 60; // 1 hour
const RATE_LIMIT_BACKOFF_SECONDS = [60, 120, 300, 900, 1800, 3600]; // 1m -> 2m -> 5m -> 15m -> 30m -> 1h
const RATE_LIMIT_AUTO_REQUEUE_AFTER_MS = 60 * 60 * 1000; // 1 hour before auto-retrying rate_limited failures
const RATE_LIMIT_AUTO_REQUEUE_MAX_AGE_MS = 24 * 60 * 60 * 1000; // stop auto-retrying after 24 hours
const RETRY_BACKOFF_SECONDS = [10, 30, 90];

const formatLearnerLevel = (level) => {
  const match = typeof level === 'string' ? level.match(/^(primary|jhs)_(\d)$/) : null;
  return match ? `${match[1] === 'primary' ? 'Primary' : 'JHS'} ${match[2]}` : null;
};

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseClampedInt(raw, fallback, min, max) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return fallback;
  }
  const parsed = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function parsePositiveInt(raw, fallback) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return fallback;
  }
  const parsed = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function parseNonNegativeInt(raw, fallback) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return fallback;
  }
  const parsed = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return parsed;
}

function formatSafeLastError(aiResult, fallbackMessage = 'AI analysis failed') {
  const status = aiResult?.ai_error_status;
  if (typeof status === 'number' && Number.isFinite(status)) {
    return `AI provider error (status ${status})`;
  }
  if (typeof aiResult?.ai_error_reason === 'string' && aiResult.ai_error_reason.trim()) {
    return aiResult.ai_error_reason.trim().slice(0, 120);
  }
  return fallbackMessage;
}

function computeBackoffSeconds(attempts) {
  const index = Math.max(0, Math.min(attempts - 1, RETRY_BACKOFF_SECONDS.length - 1));
  return RETRY_BACKOFF_SECONDS[index];
}

function resolveRateLimitDelaySec(retryAfterSeconds, releaseCount = 0) {
  if (typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds) && retryAfterSeconds >= 0) {
    return Math.min(MAX_RATE_LIMIT_DELAY_SEC, Math.ceil(retryAfterSeconds));
  }
  const index = Math.max(0, Math.min(releaseCount, RATE_LIMIT_BACKOFF_SECONDS.length - 1));
  return RATE_LIMIT_BACKOFF_SECONDS[index] ?? DEFAULT_RATE_LIMIT_DELAY_SEC;
}

/**
 * Creates an analysis worker instance. Exported so tests can run isolated or
 * racing workers with fake timers and an injected fakeDb.
 */
export function createAnalysisWorker(options = {}) {
  const db = options.db ?? supabaseAdmin;
  const analyseFn = options.analyseAnswer ?? analyseAnswer;
  const updateProfileFn = options.updateStudentProfile ?? updateStudentProfile;
  const resolveSubjectFn = options.resolveConceptSubject ?? resolveConceptSubject;
  const loadContextFn = options.loadConceptContext ?? loadConceptContext;
  const nowFn = options.now ?? (() => Date.now());
  const sleepFn = options.sleep ?? defaultSleep;

  const concurrency = parseClampedInt(
    options.concurrency ?? process.env.ANALYSIS_CONCURRENCY,
    DEFAULT_CONCURRENCY,
    MIN_CONCURRENCY,
    MAX_CONCURRENCY
  );
  const pollIntervalMs = parsePositiveInt(
    options.pollIntervalMs ?? process.env.ANALYSIS_POLL_INTERVAL_MS,
    DEFAULT_POLL_INTERVAL_MS
  );
  const idlePollIntervalMs = parsePositiveInt(
    options.idlePollIntervalMs,
    IDLE_POLL_INTERVAL_MS
  );
  const maxAttempts = parsePositiveInt(
    options.maxAttempts ?? process.env.ANALYSIS_MAX_ATTEMPTS,
    DEFAULT_MAX_ATTEMPTS
  );
  const recoveryIntervalMs = parsePositiveInt(
    options.recoveryIntervalMs,
    RECOVERY_INTERVAL_MS
  );
  const stuckLockMs = parsePositiveInt(options.stuckLockMs, STUCK_LOCK_MS);
  const maxRpm = parseNonNegativeInt(
    options.maxRpm ?? process.env.GEMINI_MAX_RPM,
    0
  );
  const rateLimitAutoRequeueAfterMs = parsePositiveInt(
    options.rateLimitAutoRequeueAfterMs ?? process.env.ANALYSIS_RATE_LIMIT_REQUEUE_AFTER_MS,
    RATE_LIMIT_AUTO_REQUEUE_AFTER_MS
  );
  const rateLimitAutoRequeueMaxAgeMs = parsePositiveInt(
    options.rateLimitAutoRequeueMaxAgeMs,
    RATE_LIMIT_AUTO_REQUEUE_MAX_AGE_MS
  );
  const alertFn = options.sendAlert ?? sendOperationalAlert;

  const limit = pLimit(concurrency);

  let running = false;
  let stopping = false;
  let pollTimer = null;
  let recoveryTimer = null;
  let activePollPromise = null;
  const inFlightJobs = new Set();

  // Rate limiting, cooldown, and config-error pause live in backend/ai/guard/.
  // Use the injected/local guard primitives when tests override clock/sleep/maxRpm;
  // otherwise consult the shared provider guard via getAiHealth().
  const getAiHealthFn = options.getAiHealth ?? getAiHealth;
  const breaker = options.circuitBreaker ?? createCircuitBreaker({ now: nowFn });
  const tokenBucket =
    maxRpm > 0
      ? createTokenBucket({
          capacity: maxRpm,
          interactiveReserve: 0,
          now: nowFn,
          sleep: sleepFn,
        })
      : null;

  const rateLimitReleaseCounts = new Map();
  const classConceptCache = new Map();

  async function getConceptContextForClass(classId, classSubject, classLevel, schoolId) {
    if (!classId || !classSubject) return null;

    const nowMs = nowFn();
    const cached = classConceptCache.get(classId);
    if (cached && nowMs < cached.expiresAt) {
      return cached.conceptContext;
    }

    try {
      const resolvedSubject = await resolveSubjectFn(classSubject);
      const conceptContext = resolvedSubject
        ? await loadContextFn(resolvedSubject, { classLevel, schoolId })
        : null;
      classConceptCache.set(classId, {
        conceptSubject: resolvedSubject,
        conceptContext,
        expiresAt: nowMs + CLASS_CONCEPT_CACHE_TTL_MS,
      });
      return conceptContext;
    } catch (err) {
      console.error(
        '[AnalysisWorker] Failed to load concept context for class:',
        err?.message || 'unknown error'
      );
      return null;
    }
  }

  function triggerRateLimitCooldown(_nowMs, delaySec) {
    breaker.recordRateLimit(delaySec);
  }

  function triggerConfigErrorPause(_nowMs, status) {
    const prevState = breaker.getHealth().state;
    breaker.recordConfigError(status);
    if (prevState !== 'config_error') {
      void alertFn({
        event: `provider_config_error:${status}`,
        severity: 'critical',
        summary: `AI provider returned configuration error HTTP ${status}. Analysis claiming paused for 5 minutes.`,
        details: { status, pauseMinutes: 5 },
      }).catch(() => {});
    }
  }

  function getPauseUntilMs() {
    const localPause = breaker.getPauseUntilMs();
    const sharedHealth = getAiHealthFn();
    const sharedRetryMs =
      sharedHealth && sharedHealth.state !== 'ok' && sharedHealth.retryAt
        ? Date.parse(sharedHealth.retryAt) || 0
        : 0;
    return Math.max(localPause, sharedRetryMs);
  }

  async function recoverStuckJobs() {
    const nowMs = nowFn();
    const cutoffIso = new Date(nowMs - stuckLockMs).toISOString();
    const nowIso = new Date(nowMs).toISOString();

    const { data, error } = await db
      .from('analysis_jobs')
      .update({
        status: 'pending',
        locked_at: null,
        updated_at: nowIso,
      })
      .eq('status', 'processing')
      .lt('locked_at', cutoffIso)
      .select('id');

    if (error) {
      console.error('[AnalysisWorker] Stuck-job recovery query failed:', error.message || error);
      return 0;
    }

    const recoveredCount = (data || []).length;
    if (recoveredCount > 0) {
      console.warn(`[AnalysisWorker] Recovered ${recoveredCount} stuck processing job(s).`);
    }
    return recoveredCount;
  }

  /**
   * Automatically requeues jobs that previously failed due to rate_limited once
   * the cooldown window (default 1 hour) has elapsed, for up to 24 hours after
   * creation so daily quota exhaustion self-heals without manual CLI intervention.
   */
  async function requeueRateLimitedJobs() {
    const nowMs = nowFn();
    if (nowMs < getPauseUntilMs()) {
      return 0;
    }

    const updatedCutoffIso = new Date(nowMs - rateLimitAutoRequeueAfterMs).toISOString();
    const oldestAllowedIso = new Date(nowMs - rateLimitAutoRequeueMaxAgeMs).toISOString();
    const nowIso = new Date(nowMs).toISOString();

    const { data, error } = await db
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
      .eq('last_error', 'rate_limited')
      .lte('updated_at', updatedCutoffIso)
      .gte('created_at', oldestAllowedIso)
      .select('id');

    if (error) {
      console.error('[AnalysisWorker] Rate-limited auto-requeue failed:', error.message || error);
      return 0;
    }

    const requeuedCount = (data || []).length;
    if (requeuedCount > 0) {
      for (const row of data) {
        rateLimitReleaseCounts.delete(row.id);
      }
      console.log(`[AnalysisWorker] Auto-requeued ${requeuedCount} rate-limited job(s) for retry.`);
    }
    return requeuedCount;
  }

  async function pollOnce() {
    if (stopping) {
      return { claimed: 0, done: 0, retried: 0, failed: 0 };
    }

    const pollStartMs = nowFn();
    if (pollStartMs < getPauseUntilMs()) {
      return { claimed: 0, done: 0, retried: 0, failed: 0 };
    }

    const nowIso = new Date(pollStartMs).toISOString();

    // 1. Fetch candidate pending jobs whose run_after <= now()
    const { data: candidates, error: selectError } = await db
      .from('analysis_jobs')
      .select('id, submission_id, status, attempts, provider_failures, run_after, created_at')
      .eq('status', 'pending')
      .lte('run_after', nowIso)
      .order('created_at', { ascending: true })
      .limit(concurrency * 2);

    if (selectError) {
      console.error('[AnalysisWorker] Poll select failed:', selectError.message || selectError);
      return { claimed: 0, done: 0, retried: 0, failed: 0 };
    }

    if (!candidates || candidates.length === 0) {
      return { claimed: 0, done: 0, retried: 0, failed: 0 };
    }

    // 2. Atomically claim each candidate with a conditional update
    const claimedJobs = [];
    for (const candidate of candidates) {
      if (stopping || nowFn() < getPauseUntilMs()) break;
      const claimNowIso = new Date(nowFn()).toISOString();
      const { data: claimed, error: claimError } = await db
        .from('analysis_jobs')
        .update({
          status: 'processing',
          locked_at: claimNowIso,
          attempts: (candidate.attempts || 0) + 1,
          updated_at: claimNowIso,
        })
        .eq('id', candidate.id)
        .eq('status', 'pending')
        .select('id, submission_id, status, attempts, provider_failures, locked_at, run_after, created_at')
        .maybeSingle();

      if (claimError) {
        console.error('[AnalysisWorker] Job claim error:', claimError.message || claimError);
        continue;
      }
      if (claimed) {
        claimedJobs.push(claimed);
      }
    }

    if (claimedJobs.length === 0) {
      return { claimed: 0, done: 0, retried: 0, failed: 0 };
    }

    // 3. Batch-load submissions, existing analyses, questions, and classes
    const submissionIds = claimedJobs.map((j) => j.submission_id);

    const [subsRes, existingAnalysesRes] = await Promise.all([
      db
        .from('submissions')
        .select('id, quiz_id, question_id, student_id, answer_content')
        .in('id', submissionIds),
      db
        .from('ai_analyses')
        .select('submission_id, root_gap, confidence_score')
        .in('submission_id', submissionIds),
    ]);

    if (subsRes.error) {
      console.error('[AnalysisWorker] Failed to batch-load submissions:', subsRes.error.message || subsRes.error);
      return { claimed: claimedJobs.length, done: 0, retried: 0, failed: 0 };
    }
    if (existingAnalysesRes.error) {
      console.error('[AnalysisWorker] Failed to batch-load existing analyses:', existingAnalysesRes.error.message || existingAnalysesRes.error);
      return { claimed: claimedJobs.length, done: 0, retried: 0, failed: 0 };
    }

    const submissions = subsRes.data || [];
    const subById = new Map(submissions.map((s) => [s.id, s]));
    const existingAnalysisBySubId = new Map(
      (existingAnalysesRes.data || []).map((a) => [a.submission_id, a])
    );

    const questionIds = [...new Set(submissions.map((s) => s.question_id).filter(Boolean))];
    const quizIds = [...new Set(submissions.map((s) => s.quiz_id).filter(Boolean))];
    let questions = [];
    let quizzes = [];
    const [qRes, qzRes] = await Promise.all([
      questionIds.length > 0
        ? db
            .from('questions')
            .select('id, class_id, topic, type, difficulty, content, correct_answer, options, explanation, concept_id, deleted_at')
            .in('id', questionIds)
        : Promise.resolve({ data: [], error: null }),
      quizIds.length > 0
        ? db
            .from('quizzes')
            .select('id, deleted_at')
            .in('id', quizIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (qRes.error) {
      console.error('[AnalysisWorker] Failed to batch-load questions:', qRes.error.message || qRes.error);
      return { claimed: claimedJobs.length, done: 0, retried: 0, failed: 0 };
    }
    if (qzRes.error) {
      console.error('[AnalysisWorker] Failed to batch-load quizzes:', qzRes.error.message || qzRes.error);
      return { claimed: claimedJobs.length, done: 0, retried: 0, failed: 0 };
    }
    questions = qRes.data || [];
    quizzes = qzRes.data || [];

    const questionById = new Map(questions.map((q) => [q.id, q]));
    const quizById = new Map(quizzes.map((qz) => [qz.id, qz]));
    const classIds = [...new Set(questions.map((q) => q.class_id).filter(Boolean))];
    let classes = [];
    if (classIds.length > 0) {
      const { data: cData, error: cError } = await db
        .from('classes')
        .select('id, subject, class_level, school_id, deleted_at')
        .in('id', classIds);

      if (cError) {
        console.error('[AnalysisWorker] Failed to batch-load classes:', cError.message || cError);
      } else {
        classes = cData || [];
      }
    }
    const classById = new Map(classes.map((c) => [c.id, c]));

    // Load concept context ONCE per active class that has at least one active claimed job (60s per-class cache)
    const activeClassIdsNeedingConcepts = new Set();
    for (const job of claimedJobs) {
      const sub = subById.get(job.submission_id);
      const question = sub ? questionById.get(sub.question_id) : null;
      const cls = question ? classById.get(question.class_id) : null;
      const quiz = sub?.quiz_id ? quizById.get(sub.quiz_id) : null;
      if (
        sub &&
        question &&
        question.deleted_at === null &&
        cls?.subject &&
        cls.deleted_at === null &&
        (!quiz || quiz.deleted_at === null)
      ) {
        activeClassIdsNeedingConcepts.add(cls.id);
      }
    }

    const conceptContextByClassId = new Map();
    await Promise.all(
      [...activeClassIdsNeedingConcepts].map(async (classId) => {
        const cls = classById.get(classId);
        const ctx = await getConceptContextForClass(classId, cls.subject, cls.class_level, cls.school_id);
        conceptContextByClassId.set(classId, ctx);
      })
    );

    // 4. Process each claimed job with bounded concurrency via p-limit
    let doneCount = 0;
    let retriedCount = 0;
    let failedCount = 0;

    const tasks = claimedJobs.map((job) =>
      limit(async () => {
        const jobPromise = (async () => {
          const sub = subById.get(job.submission_id);
          const question = sub ? questionById.get(sub.question_id) : null;
          const cls = question ? classById.get(question.class_id) : null;
          const quiz = sub?.quiz_id ? quizById.get(sub.quiz_id) : null;

          if (!sub || !question) {
            await db
              .from('analysis_jobs')
              .update({
                status: 'failed',
                locked_at: null,
                last_error: 'Missing submission or question',
                updated_at: new Date(nowFn()).toISOString(),
              })
              .eq('id', job.id);
            rateLimitReleaseCounts.delete(job.id);
            failedCount += 1;
            return;
          }

          if (
            question.deleted_at !== null ||
            (cls && cls.deleted_at !== null) ||
            (quiz && quiz.deleted_at !== null)
          ) {
            await db
              .from('analysis_jobs')
              .update({
                status: 'failed',
                locked_at: null,
                last_error: 'source_deleted',
                updated_at: new Date(nowFn()).toISOString(),
              })
              .eq('id', job.id);
            rateLimitReleaseCounts.delete(job.id);
            failedCount += 1;
            return;
          }

          // If a usable analysis already exists (e.g. crash right before marking done),
          // mark done without re-calling AI or double-counting student_profiles.
          const existingAnalysis = existingAnalysisBySubId.get(sub.id);
          if (existingAnalysis && isUsableAnalysis(existingAnalysis)) {
            await db
              .from('analysis_jobs')
              .update({
                status: 'done',
                locked_at: null,
                last_error: null,
                updated_at: new Date(nowFn()).toISOString(),
              })
              .eq('id', job.id);
            rateLimitReleaseCounts.delete(job.id);
            doneCount += 1;
            return;
          }

          const subject = classById.get(question.class_id)?.subject || 'General';
          const conceptContext = conceptContextByClassId.get(question.class_id) ?? null;

          // Apply guard-backed token bucket when explicit maxRpm is configured
          if (tokenBucket) {
            await tokenBucket.acquire('background', { shouldStop: () => stopping });
          }

          let aiResult;
          try {
            aiResult = await analyseFn(
              {
                submission_id: sub.id,
                subject,
                learner_level: formatLearnerLevel(cls?.class_level),
                topic: question.topic,
                difficulty: question.difficulty,
                question: question.content,
                correct_answer: question.correct_answer,
                student_answer: sub.answer_content,
                question_type: question.type,
                options: question.options || [],
                question_explanation: question.explanation || null,
                question_concept_id: question.concept_id ?? null,
                ...(conceptContext ? { concept_context: conceptContext } : {}),
              },
              {
                priority: 'background',
                feature: 'analysis',
                classId: cls?.id ?? null,
                schoolId: cls?.school_id ?? null,
              }
            );
          } catch (unexpectedErr) {
            // analyseAnswer never throws on provider failures, but guard against validation errors
            aiResult = {
              ai_failed: true,
              ai_error_status: typeof unexpectedErr?.status === 'number' ? unexpectedErr.status : null,
              ai_retry_after_seconds:
                typeof unexpectedErr?.retryAfterSeconds === 'number'
                  ? unexpectedErr.retryAfterSeconds
                  : null,
              ai_error_reason: 'Analysis validation error',
            };
          }

          const isSuccess = !aiResult?.ai_failed && isUsableAnalysis(aiResult);

          if (isSuccess) {
            if (!existingAnalysis) {
              const { error: insertErr } = await db
                .from('ai_analyses')
                .upsert(
                  [{
                    submission_id: sub.id,
                    is_correct: aiResult.is_correct,
                    root_gap: aiResult.root_gap,
                    explanation: aiResult.explanation,
                    next_step: aiResult.next_step ?? null,
                    teacher_report: aiResult.teacher_report,
                    confidence_score: aiResult.confidence_score,
                    concept_id: aiResult.concept_id ?? null,
                    concept_flagged: Boolean(aiResult.concept_flagged),
                    suggested_concept: aiResult.suggested_concept ?? null,
                  }],
                  { onConflict: 'submission_id', ignoreDuplicates: true }
                );

              if (insertErr) {
                console.error('[AnalysisWorker] Failed to persist ai_analyses row:', insertErr.message || insertErr);
                const nowMs = nowFn();
                const shouldRetry = job.attempts < maxAttempts;
                const backoffSec = computeBackoffSeconds(job.attempts);
                await db
                  .from('analysis_jobs')
                  .update({
                    status: shouldRetry ? 'pending' : 'failed',
                    locked_at: null,
                    run_after: shouldRetry
                      ? new Date(nowMs + backoffSec * 1000).toISOString()
                      : job.run_after,
                    last_error: 'Database insert error',
                    updated_at: new Date(nowMs).toISOString(),
                  })
                  .eq('id', job.id);
                if (shouldRetry) retriedCount += 1;
                else failedCount += 1;
                return;
              }
            }

            // Mark job 'done' BEFORE updating student_profiles so a crash never double-counts
            await db
              .from('analysis_jobs')
              .update({
                status: 'done',
                locked_at: null,
                last_error: null,
                updated_at: new Date(nowFn()).toISOString(),
              })
              .eq('id', job.id);

            rateLimitReleaseCounts.delete(job.id);
            doneCount += 1;

            // Best-effort student profile update (never fail the job)
            try {
              const effectiveConceptId = aiResult.concept_id ?? question.concept_id ?? null;
              await updateProfileFn(sub.student_id, subject, question.topic, aiResult.is_correct, effectiveConceptId);
              await recordConceptProgress(sub.student_id, effectiveConceptId, sub.id);
            } catch (profileErr) {
              console.error(
                '[AnalysisWorker] Best-effort student profile update failed:',
                profileErr?.message || 'unknown error'
              );
            }
            return;
          }

          // AI failure path — do NOT write a fallback ai_analyses row
          const status = aiResult?.ai_error_status;
          const retryAfterSeconds = aiResult?.ai_retry_after_seconds ?? null;
          const errorName = aiResult?.ai_error_name ?? null;
          const nowMs = nowFn();
          const nowUpdateIso = new Date(nowMs).toISOString();

          // (0) Guard shed (AiBusyError / AiUnavailableError): never consume an attempt
          if (errorName === 'AiBusyError' || errorName === 'AiUnavailableError') {
            const delaySec = resolveRateLimitDelaySec(retryAfterSeconds, 0);
            const restoredAttempts = Math.max(0, (job.attempts || 1) - 1);
            await db
              .from('analysis_jobs')
              .update({
                status: 'pending',
                attempts: restoredAttempts,
                locked_at: null,
                run_after: new Date(nowMs + delaySec * 1000).toISOString(),
                last_error: errorName === 'AiBusyError' ? 'ai_busy' : 'ai_unavailable',
                updated_at: nowUpdateIso,
              })
              .eq('id', job.id);
            retriedCount += 1;
            return;
          }

          // (a) Rate limit: 429 or any status with Retry-After. Never consumes a
          // per-job attempt; cooldown applies to the whole worker/provider queue.
          const isRateLimited =
            status === 429 ||
            (typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds) && retryAfterSeconds >= 0);

          if (isRateLimited) {
            const previousReleases = rateLimitReleaseCounts.get(job.id) || 0;
            const delaySec = resolveRateLimitDelaySec(retryAfterSeconds, previousReleases);
            triggerRateLimitCooldown(nowMs, delaySec);

            const restoredAttempts = Math.max(0, (job.attempts || 1) - 1);

            rateLimitReleaseCounts.set(job.id, previousReleases + 1);
            await db
              .from('analysis_jobs')
              .update({
                status: 'pending',
                attempts: restoredAttempts,
                provider_failures: (job.provider_failures || 0) + 1,
                locked_at: null,
                run_after: new Date(nowMs + delaySec * 1000).toISOString(),
                last_error: 'rate_limited',
                updated_at: nowUpdateIso,
              })
              .eq('id', job.id);
            retriedCount += 1;
            return;
          }

          // Provider availability/configuration errors remain pending. Only an
          // invalid per-job response (e.g. unparsable model output) consumes attempts.
          if (typeof status === 'number' && CONFIG_ERROR_STATUSES.has(status)) {
            triggerConfigErrorPause(nowMs, status);
            await db
              .from('analysis_jobs')
              .update({
                status: 'pending',
                attempts: Math.max(0, (job.attempts || 1) - 1),
                provider_failures: (job.provider_failures || 0) + 1,
                locked_at: null,
                run_after: new Date(nowMs + 300_000).toISOString(),
                last_error: `provider_config_error:${status}`,
                updated_at: nowUpdateIso,
              })
              .eq('id', job.id);
            retriedCount += 1;
            return;
          }

          const lastError = formatSafeLastError(aiResult);
          if (aiResult?.ai_error_kind === 'provider') {
            const failures = (job.provider_failures || 0) + 1;
            const backoffSec = RETRY_BACKOFF_SECONDS[
              Math.min(failures - 1, RETRY_BACKOFF_SECONDS.length - 1)
            ];
            await db
              .from('analysis_jobs')
              .update({
                status: 'pending',
                attempts: Math.max(0, (job.attempts || 1) - 1),
                provider_failures: failures,
                locked_at: null,
                run_after: new Date(nowMs + backoffSec * 1000).toISOString(),
                last_error: lastError,
                updated_at: nowUpdateIso,
              })
              .eq('id', job.id);
            retriedCount += 1;
            return;
          }

          // Invalid output and other per-job failures consume the bounded job attempts.
          if (job.attempts < maxAttempts) {
            const backoffSec = computeBackoffSeconds(job.attempts);
            await db
              .from('analysis_jobs')
              .update({
                status: 'pending',
                locked_at: null,
                run_after: new Date(nowMs + backoffSec * 1000).toISOString(),
                last_error: lastError,
                updated_at: nowUpdateIso,
              })
              .eq('id', job.id);
            retriedCount += 1;
          } else {
            rateLimitReleaseCounts.delete(job.id);
            await db
              .from('analysis_jobs')
              .update({
                status: 'failed',
                locked_at: null,
                last_error: lastError,
                updated_at: nowUpdateIso,
              })
              .eq('id', job.id);
            failedCount += 1;
          }
        })();

        inFlightJobs.add(jobPromise);
        try {
          await jobPromise;
        } finally {
          inFlightJobs.delete(jobPromise);
        }
      })
    );

    await Promise.all(tasks);

    console.log(
      `[AnalysisWorker] Poll complete: claimed=${claimedJobs.length} done=${doneCount} retried=${retriedCount} failed=${failedCount}`
    );

    if (failedCount > 0 && breaker.getHealth().state !== 'config_error') {
      void alertFn({
        event: 'analysis_jobs_failed',
        severity: 'warning',
        summary: `${failedCount} AI analysis job(s) failed in the latest worker poll.`,
        details: { claimed: claimedJobs.length, done: doneCount, retried: retriedCount, failed: failedCount },
      }).catch(() => {});
    }

    return {
      claimed: claimedJobs.length,
      done: doneCount,
      retried: retriedCount,
      failed: failedCount,
    };
  }

  function scheduleNextPoll(delayMs) {
    if (stopping || !running) return;
    pollTimer = setTimeout(runPollCycle, delayMs);
    if (typeof pollTimer.unref === 'function') {
      pollTimer.unref();
    }
  }

  async function runPollCycle() {
    pollTimer = null;
    if (stopping || !running) return;

    const currentPoll = pollOnce();
    activePollPromise = currentPoll;

    let result = { claimed: 0 };
    try {
      result = await currentPoll;
    } catch (err) {
      console.error('[AnalysisWorker] Unexpected poll error:', err?.message || err);
    } finally {
      if (activePollPromise === currentPoll) {
        activePollPromise = null;
      }
    }

    if (!stopping && running) {
      const nowMs = nowFn();
      const pauseRemainingMs = getPauseUntilMs() - nowMs;
      let nextDelay;
      if (pauseRemainingMs > 0) {
        nextDelay = Math.max(pollIntervalMs, pauseRemainingMs);
      } else {
        nextDelay = result.claimed > 0 ? pollIntervalMs : idlePollIntervalMs;
      }
      scheduleNextPoll(nextDelay);
    }
  }

  function start() {
    if (running) return;
    if (options.respectEnv !== false && process.env.ANALYSIS_WORKER_ENABLED === 'false') {
      console.log('[AnalysisWorker] Disabled via ANALYSIS_WORKER_ENABLED=false.');
      return;
    }

    running = true;
    stopping = false;
    console.log(
      `[AnalysisWorker] Started (concurrency=${concurrency}, pollMs=${pollIntervalMs}, maxAttempts=${maxAttempts}, maxRpm=${maxRpm}).`
    );

    // Recover stuck jobs and eligible rate-limited jobs on startup, then begin polling immediately
    Promise.all([
      recoverStuckJobs().catch((err) => {
        console.error('[AnalysisWorker] Startup recovery error:', err?.message || err);
      }),
      requeueRateLimitedJobs().catch((err) => {
        console.error('[AnalysisWorker] Startup rate-limit auto-requeue error:', err?.message || err);
      }),
    ]).finally(() => {
      if (running && !stopping) {
        scheduleNextPoll(0);
      }
    });

    // Periodic stuck-job recovery and rate-limited auto-requeue every 60s
    recoveryTimer = setInterval(() => {
      if (stopping || !running) return;
      recoverStuckJobs().catch((err) => {
        console.error('[AnalysisWorker] Periodic recovery error:', err?.message || err);
      });
      requeueRateLimitedJobs().catch((err) => {
        console.error('[AnalysisWorker] Periodic rate-limit auto-requeue error:', err?.message || err);
      });
    }, recoveryIntervalMs);

    if (typeof recoveryTimer.unref === 'function') {
      recoveryTimer.unref();
    }
  }

  async function stop(timeoutMs = DEFAULT_SHUTDOWN_TIMEOUT_MS) {
    if (!running && !activePollPromise && inFlightJobs.size === 0) {
      return;
    }

    stopping = true;
    running = false;

    if (pollTimer) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
    if (recoveryTimer) {
      clearInterval(recoveryTimer);
      recoveryTimer = null;
    }

    const pendingWork = [];
    if (activePollPromise) pendingWork.push(activePollPromise);
    for (const p of inFlightJobs) pendingWork.push(p);

    if (pendingWork.length === 0) {
      return;
    }

    let timeoutHandle;
    try {
      await Promise.race([
        Promise.allSettled(pendingWork),
        new Promise((resolve) => {
          timeoutHandle = setTimeout(() => {
            console.warn(
              `[AnalysisWorker] Shutdown wait timed out after ${timeoutMs}ms with ${inFlightJobs.size} in-flight job(s).`
            );
            resolve();
          }, timeoutMs);
          if (typeof timeoutHandle.unref === 'function') {
            timeoutHandle.unref();
          }
        }),
      ]);
    } finally {
      if (timeoutHandle) clearTimeout(timeoutHandle);
    }
  }

  return {
    start,
    stop,
    pollOnce,
    recoverStuckJobs,
    requeueRateLimitedJobs,
    get isRunning() {
      return running;
    },
    get concurrency() {
      return concurrency;
    },
    get cooldownUntilMs() {
      return getPauseUntilMs();
    },
  };
}

let defaultWorker = null;

export function startAnalysisWorker(options = {}) {
  if (process.env.ANALYSIS_WORKER_ENABLED === 'false' && options.respectEnv !== false) {
    console.log('[AnalysisWorker] Disabled via ANALYSIS_WORKER_ENABLED=false.');
    return null;
  }
  if (!defaultWorker) {
    defaultWorker = createAnalysisWorker(options);
  }
  defaultWorker.start();
  return defaultWorker;
}

export async function stopAnalysisWorker(timeoutMs = DEFAULT_SHUTDOWN_TIMEOUT_MS) {
  if (!defaultWorker) return;
  const worker = defaultWorker;
  defaultWorker = null;
  await worker.stop(timeoutMs);
}
