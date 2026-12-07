import pLimit from 'p-limit';
import supabaseAdmin from '../lib/supabaseAdmin.js';
import { analyseAnswer } from '../ai/analyseAnswer.js';
import { updateStudentProfile } from '../services/studentProfileService.js';
import { isUsableAnalysis } from '../services/insightsCalculations.js';

const DEFAULT_CONCURRENCY = 5;
const MIN_CONCURRENCY = 1;
const MAX_CONCURRENCY = 10;
const DEFAULT_POLL_INTERVAL_MS = 2000;
const IDLE_POLL_INTERVAL_MS = 10000;
const DEFAULT_MAX_ATTEMPTS = 3;
const RECOVERY_INTERVAL_MS = 60_000;
const STUCK_LOCK_MS = 2 * 60 * 1000;
const DEFAULT_SHUTDOWN_TIMEOUT_MS = 25_000;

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

/**
 * Creates an analysis worker instance. Exported so tests can run isolated or
 * racing workers with fake timers and an injected fakeDb.
 */
export function createAnalysisWorker(options = {}) {
  const db = options.db ?? supabaseAdmin;
  const analyseFn = options.analyseAnswer ?? analyseAnswer;
  const updateProfileFn = options.updateStudentProfile ?? updateStudentProfile;
  const nowFn = options.now ?? (() => Date.now());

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

  const limit = pLimit(concurrency);

  let running = false;
  let stopping = false;
  let pollTimer = null;
  let recoveryTimer = null;
  let activePollPromise = null;
  const inFlightJobs = new Set();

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

  async function pollOnce() {
    if (stopping) {
      return { claimed: 0, done: 0, retried: 0, failed: 0 };
    }

    const nowIso = new Date(nowFn()).toISOString();

    // 1. Fetch candidate pending jobs whose run_after <= now()
    const { data: candidates, error: selectError } = await db
      .from('analysis_jobs')
      .select('id, submission_id, status, attempts, run_after, created_at')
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
      if (stopping) break;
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
        .select('id, submission_id, status, attempts, locked_at, run_after, created_at')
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
    let questions = [];
    if (questionIds.length > 0) {
      const { data: qData, error: qError } = await db
        .from('questions')
        .select('id, class_id, topic, type, difficulty, content, correct_answer, options, explanation')
        .in('id', questionIds);

      if (qError) {
        console.error('[AnalysisWorker] Failed to batch-load questions:', qError.message || qError);
        return { claimed: claimedJobs.length, done: 0, retried: 0, failed: 0 };
      }
      questions = qData || [];
    }

    const questionById = new Map(questions.map((q) => [q.id, q]));
    const classIds = [...new Set(questions.map((q) => q.class_id).filter(Boolean))];
    let classes = [];
    if (classIds.length > 0) {
      const { data: cData, error: cError } = await db
        .from('classes')
        .select('id, subject')
        .in('id', classIds);

      if (cError) {
        console.error('[AnalysisWorker] Failed to batch-load classes:', cError.message || cError);
      } else {
        classes = cData || [];
      }
    }
    const classById = new Map(classes.map((c) => [c.id, c]));

    // 4. Process each claimed job with bounded concurrency via p-limit
    let doneCount = 0;
    let retriedCount = 0;
    let failedCount = 0;
    let fourXxCount = 0;

    const tasks = claimedJobs.map((job) =>
      limit(async () => {
        const jobPromise = (async () => {
          const sub = subById.get(job.submission_id);
          const question = sub ? questionById.get(sub.question_id) : null;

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
            doneCount += 1;
            return;
          }

          const subject = classById.get(question.class_id)?.subject || 'General';

          let aiResult;
          try {
            aiResult = await analyseFn({
              submission_id: sub.id,
              subject,
              topic: question.topic,
              difficulty: question.difficulty,
              question: question.content,
              correct_answer: question.correct_answer,
              student_answer: sub.answer_content,
              question_type: question.type,
              options: question.options || [],
              question_explanation: question.explanation || null,
            });
          } catch (unexpectedErr) {
            // analyseAnswer never throws on provider failures, but guard against validation errors
            aiResult = {
              ai_failed: true,
              ai_error_status: typeof unexpectedErr?.status === 'number' ? unexpectedErr.status : null,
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
                  }],
                  { onConflict: 'submission_id', ignoreDuplicates: true }
                );

              if (insertErr) {
                console.error('[AnalysisWorker] Failed to persist ai_analyses row:', insertErr.message || insertErr);
                // Re-queue or fail the job rather than marking done without an analysis
                const nowMs = nowFn();
                const shouldRetry = job.attempts < maxAttempts;
                const backoffSec = job.attempts === 1 ? 10 : 30;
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

            doneCount += 1;

            // Best-effort student profile update (never fail the job)
            try {
              await updateProfileFn(sub.student_id, subject, question.topic, aiResult.is_correct);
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
          if (typeof status === 'number' && status >= 400 && status < 500) {
            fourXxCount += 1;
          }

          const lastError = formatSafeLastError(aiResult);
          const nowMs = nowFn();
          const nowUpdateIso = new Date(nowMs).toISOString();

          if (job.attempts < maxAttempts) {
            const backoffSec = job.attempts === 1 ? 10 : 30;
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

    if (
      claimedJobs.length > 0 &&
      fourXxCount === claimedJobs.length &&
      retriedCount + failedCount === claimedJobs.length
    ) {
      console.error(
        '[AnalysisWorker] AI provider configuration error: every job in poll failed with a 4xx provider status.'
      );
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
      const nextDelay = result.claimed > 0 ? pollIntervalMs : idlePollIntervalMs;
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
      `[AnalysisWorker] Started (concurrency=${concurrency}, pollMs=${pollIntervalMs}, maxAttempts=${maxAttempts}).`
    );

    // Recover stuck jobs on startup, then begin polling immediately
    recoverStuckJobs()
      .catch((err) => {
        console.error('[AnalysisWorker] Startup recovery error:', err?.message || err);
      })
      .finally(() => {
        if (running && !stopping) {
          scheduleNextPoll(0);
        }
      });

    // Periodic stuck-job recovery every 60s
    recoveryTimer = setInterval(() => {
      if (stopping || !running) return;
      recoverStuckJobs().catch((err) => {
        console.error('[AnalysisWorker] Periodic recovery error:', err?.message || err);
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
    get isRunning() {
      return running;
    },
    get concurrency() {
      return concurrency;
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
