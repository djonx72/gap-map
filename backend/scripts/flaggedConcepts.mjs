import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireSafeRun } from './_guard.js';
import { activeClassesQuery, activeQuestionsQuery } from '../services/activeRecords.js';

const __filename = fileURLToPath(import.meta.url);

export function parseArgs(argv) {
  let limit = 20;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--limit') {
      const parsed = Number.parseInt(argv[i + 1], 10);
      if (Number.isFinite(parsed) && parsed > 0) limit = parsed;
      i += 1;
    } else if (arg.startsWith('--limit=')) {
      const parsed = Number.parseInt(arg.slice('--limit='.length), 10);
      if (Number.isFinite(parsed) && parsed > 0) limit = parsed;
    }
  }
  return { limit };
}

/**
 * Read-only summary of the most common `suggested_concept` values among
 * flagged `ai_analyses` rows (`concept_flagged = true`), grouped by class subject.
 * Never queries or logs student PII or answer text.
 */
export async function summarizeFlaggedConcepts({
  db,
  limit = 20,
  logger = console,
}) {
  if (!db) {
    throw new Error('Database client is required');
  }

  const { data: flaggedRows, error: flaggedErr } = await db
    .from('ai_analyses')
    .select('submission_id, suggested_concept')
    .eq('concept_flagged', true);

  if (flaggedErr) {
    throw new Error(`Failed to query flagged ai_analyses: ${flaggedErr.message || flaggedErr}`);
  }

  const flagged = flaggedRows || [];
  if (flagged.length === 0) {
    logger.log('[flaggedConcepts] No flagged analyses found.');
    return { totalFlagged: 0, bySubject: {} };
  }

  const submissionIds = [...new Set(flagged.map((r) => r.submission_id).filter(Boolean))];
  const { data: subs, error: subsErr } = await db
    .from('submissions')
    .select('id, question_id')
    .in('id', submissionIds);

  if (subsErr) {
    throw new Error(`Failed to query submissions: ${subsErr.message || subsErr}`);
  }

  const subById = new Map((subs || []).map((s) => [s.id, s]));
  const questionIds = [...new Set((subs || []).map((s) => s.question_id).filter(Boolean))];

  let questions = [];
  if (questionIds.length > 0) {
    const { data: qData, error: qErr } = await activeQuestionsQuery('id, class_id', db).in(
      'id',
      questionIds
    );

    if (qErr) {
      throw new Error(`Failed to query questions: ${qErr.message || qErr}`);
    }
    questions = qData || [];
  }

  const questionById = new Map(questions.map((q) => [q.id, q]));
  const classIds = [...new Set(questions.map((q) => q.class_id).filter(Boolean))];

  let classes = [];
  if (classIds.length > 0) {
    const { data: cData, error: cErr } = await activeClassesQuery('id, subject', db).in(
      'id',
      classIds
    );

    if (cErr) {
      throw new Error(`Failed to query classes: ${cErr.message || cErr}`);
    }
    classes = cData || [];
  }

  const classById = new Map(classes.map((c) => [c.id, c]));

  // Aggregate counts per subject -> suggested_concept (active questions & classes only)
  const countsBySubject = new Map();
  let activeFlaggedCount = 0;

  for (const row of flagged) {
    const sub = subById.get(row.submission_id);
    const question = sub ? questionById.get(sub.question_id) : null;
    const cls = question ? classById.get(question.class_id) : null;
    if (!question || !cls) continue;
    activeFlaggedCount += 1;
    const subject = cls.subject?.trim() || '(Unknown subject)';
    const suggestion =
      typeof row.suggested_concept === 'string' && row.suggested_concept.trim()
        ? row.suggested_concept.trim()
        : '(no suggestion)';

    if (!countsBySubject.has(subject)) {
      countsBySubject.set(subject, new Map());
    }
    const map = countsBySubject.get(subject);
    map.set(suggestion, (map.get(suggestion) || 0) + 1);
  }

  const bySubject = {};
  logger.log(`[flaggedConcepts] Total flagged analyses: ${activeFlaggedCount}`);

  for (const subject of [...countsBySubject.keys()].sort()) {
    const sorted = [...countsBySubject.get(subject).entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, limit)
      .map(([suggested_concept, count]) => ({ suggested_concept, count }));

    bySubject[subject] = sorted;
    logger.log(`\nSubject: ${subject}`);
    for (const item of sorted) {
      logger.log(`  - ${item.suggested_concept}: ${item.count}`);
    }
  }

  return { totalFlagged: activeFlaggedCount, bySubject };
}

// CLI entry point
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  requireSafeRun({
    scriptName: 'flaggedConcepts.mjs',
    summary:
      'Read-only report of the most common suggested_concept values among flagged ai_analyses rows per subject.',
  });

  try {
    const { limit } = parseArgs(process.argv.slice(2));
    const { default: supabaseAdmin } = await import('../lib/supabaseAdmin.js');
    await summarizeFlaggedConcepts({ db: supabaseAdmin, limit });
  } catch (err) {
    console.error('[flaggedConcepts] Error:', err?.message || err);
    process.exit(1);
  }
}
