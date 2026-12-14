import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  activeClassesQuery,
  activeQuestionsQuery,
  activeQuizzesQuery,
  getActiveQuizById,
} from '../services/activeRecords.js';

const __filename = fileURLToPath(import.meta.url);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseArgs(argv) {
  let confirm = false;
  let quizId = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--confirm') {
      confirm = true;
    } else if (arg === '--quiz') {
      quizId = argv[i + 1] ?? null;
      i += 1;
    } else if (arg.startsWith('--quiz=')) {
      quizId = arg.slice('--quiz='.length);
    }
  }

  if (quizId !== null && !UUID_RE.test(quizId)) {
    throw new Error(`Invalid --quiz UUID: ${quizId}`);
  }

  return { confirm, quizId };
}

/**
 * Lists failed analysis_jobs (grouped by last_error) and, when `confirm` is true,
 * resets them to status='pending', attempts=0, locked_at=null, last_error=null.
 *
 * Dry-run is the default. Refuses to run under NODE_ENV=production unless
 * `confirm` is explicitly true. Never queries or prints student answer text.
 */
export async function requeueFailedJobs({
  db,
  confirm = false,
  quizId = null,
  nodeEnv = process.env.NODE_ENV,
  now = () => new Date(),
  logger = console,
}) {
  if (!db) {
    throw new Error('Database client is required');
  }

  if (nodeEnv === 'production' && !confirm) {
    logger.error(
      '[requeueFailedJobs] Refusing to run under NODE_ENV=production without explicit --confirm flag.'
    );
    return {
      ok: false,
      refused: true,
      dryRun: true,
      totalFailed: 0,
      countsByError: {},
      requeued: 0,
    };
  }

  let submissionIdsFilter = null;
  if (quizId) {
    const { data: activeQuiz, error: quizErr } = await getActiveQuizById(quizId, 'id, class_id', db);
    if (quizErr) {
      throw new Error(`Failed to verify quiz ${quizId}: ${quizErr.message || quizErr}`);
    }
    if (!activeQuiz) {
      logger.log(`[requeueFailedJobs] Quiz ${quizId} not found or deleted — skipping.`);
      return {
        ok: true,
        refused: false,
        dryRun: !confirm,
        totalFailed: 0,
        countsByError: {},
        requeued: 0,
      };
    }

    const { data: subs, error: subsErr } = await db
      .from('submissions')
      .select('id')
      .eq('quiz_id', quizId);

    if (subsErr) {
      throw new Error(`Failed to load submissions for quiz ${quizId}: ${subsErr.message || subsErr}`);
    }

    submissionIdsFilter = (subs || []).map((s) => s.id);
    if (submissionIdsFilter.length === 0) {
      logger.log(`[requeueFailedJobs] No submissions found for quiz ${quizId}.`);
      return {
        ok: true,
        refused: false,
        dryRun: !confirm,
        totalFailed: 0,
        countsByError: {},
        requeued: 0,
      };
    }
  }

  let query = db
    .from('analysis_jobs')
    .select('id, submission_id, last_error, attempts')
    .eq('status', 'failed');

  if (submissionIdsFilter) {
    query = query.in('submission_id', submissionIdsFilter);
  }

  const { data: failedJobs, error: fetchErr } = await query;
  if (fetchErr) {
    throw new Error(`Failed to query failed analysis_jobs: ${fetchErr.message || fetchErr}`);
  }

  // Exclude jobs whose source question, quiz, or class is soft-deleted (or already marked source_deleted)
  let jobs = (failedJobs || []).filter((j) => j.last_error !== 'source_deleted');
  if (jobs.length > 0) {
    const jobSubIds = [...new Set(jobs.map((j) => j.submission_id).filter(Boolean))];
    const { data: jobSubs, error: jobSubsErr } = await db
      .from('submissions')
      .select('id, quiz_id, question_id')
      .in('id', jobSubIds);
    if (jobSubsErr) {
      throw new Error(`Failed to verify submission sources: ${jobSubsErr.message || jobSubsErr}`);
    }

    const subById = new Map((jobSubs || []).map((s) => [s.id, s]));
    const qIds = [...new Set((jobSubs || []).map((s) => s.question_id).filter(Boolean))];
    const qzIds = [...new Set((jobSubs || []).map((s) => s.quiz_id).filter(Boolean))];

    const [activeQRes, activeQzRes] = await Promise.all([
      qIds.length > 0 ? activeQuestionsQuery('id, class_id', db).in('id', qIds) : Promise.resolve({ data: [], error: null }),
      qzIds.length > 0 ? activeQuizzesQuery('id, class_id', db).in('id', qzIds) : Promise.resolve({ data: [], error: null }),
    ]);
    if (activeQRes.error) throw new Error(`Failed to verify active questions: ${activeQRes.error.message}`);
    if (activeQzRes.error) throw new Error(`Failed to verify active quizzes: ${activeQzRes.error.message}`);

    const activeQById = new Map((activeQRes.data || []).map((q) => [q.id, q]));
    const activeQzById = new Map((activeQzRes.data || []).map((qz) => [qz.id, qz]));
    const cIds = [...new Set([...activeQById.values()].map((q) => q.class_id).filter(Boolean))];
    const activeCRes =
      cIds.length > 0
        ? await activeClassesQuery('id', db).in('id', cIds)
        : { data: [], error: null };
    if (activeCRes.error) throw new Error(`Failed to verify active classes: ${activeCRes.error.message}`);
    const activeClassIds = new Set((activeCRes.data || []).map((c) => c.id));

    jobs = jobs.filter((job) => {
      const sub = subById.get(job.submission_id);
      if (!sub) return false;
      const q = activeQById.get(sub.question_id);
      if (!q || !activeClassIds.has(q.class_id)) return false;
      if (sub.quiz_id && !activeQzById.has(sub.quiz_id)) return false;
      return true;
    });
  }
  const countsByError = {};
  for (const job of jobs) {
    const key = job.last_error || '(none)';
    countsByError[key] = (countsByError[key] || 0) + 1;
  }

  logger.log(
    `[requeueFailedJobs] Found ${jobs.length} failed job(s)${quizId ? ` for quiz ${quizId}` : ''}.`
  );
  for (const [errKey, count] of Object.entries(countsByError).sort((a, b) => b[1] - a[1])) {
    logger.log(`  - ${errKey}: ${count}`);
  }

  if (!confirm) {
    logger.log('[requeueFailedJobs] Dry-run only — no rows modified. Pass --confirm to requeue.');
    return {
      ok: true,
      refused: false,
      dryRun: true,
      totalFailed: jobs.length,
      countsByError,
      requeued: 0,
    };
  }

  if (jobs.length === 0) {
    return {
      ok: true,
      refused: false,
      dryRun: false,
      totalFailed: 0,
      countsByError,
      requeued: 0,
    };
  }

  const nowIso = now().toISOString();
  const jobIds = jobs.map((j) => j.id);
  const { data: updated, error: updateErr } = await db
    .from('analysis_jobs')
    .update({
      status: 'pending',
      attempts: 0,
      last_error: null,
      locked_at: null,
      run_after: nowIso,
      updated_at: nowIso,
    })
    .in('id', jobIds)
    .eq('status', 'failed')
    .select('id');

  if (updateErr) {
    throw new Error(`Failed to requeue analysis_jobs: ${updateErr.message || updateErr}`);
  }

  const requeued = (updated || []).length;
  logger.log(`[requeueFailedJobs] Requeued ${requeued} failed job(s) to pending (attempts=0).`);

  return {
    ok: true,
    refused: false,
    dryRun: false,
    totalFailed: jobs.length,
    countsByError,
    requeued,
  };
}

// CLI entry point
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  try {
    const { confirm, quizId } = parseArgs(process.argv.slice(2));
    await import('dotenv/config');
    const { default: supabaseAdmin } = await import('../lib/supabaseAdmin.js');
    const result = await requeueFailedJobs({
      db: supabaseAdmin,
      confirm,
      quizId,
      nodeEnv: process.env.NODE_ENV,
    });
    if (!result.ok) {
      process.exit(1);
    }
  } catch (err) {
    console.error('[requeueFailedJobs] Error:', err?.message || err);
    process.exit(1);
  }
}
