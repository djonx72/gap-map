// backend/scripts/runQualityHarness.js
// CLI runner for GapMap's AI quality harness and teacher-review CSV workflow.
//
// Usage:
//   node scripts/runQualityHarness.js                         # DRY RUN (zero AI/DB calls)
//   node scripts/runQualityHarness.js --run [--limit N] [--only <category>] [--cases <file>]
//   node scripts/runQualityHarness.js --save-baseline [--allow-unreviewed]
//   node scripts/runQualityHarness.js --export-csv [--cases <file>]
//   node scripts/runQualityHarness.js --import-csv <file> --reviewer "Name" [--cases <file>]

import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load backend/.env regardless of cwd without overriding shell environment variables
dotenv.config({ path: path.resolve(__dirname, '../.env'), quiet: true });

// Safety guard: refuse to run in production (mirrors backend/scripts/_guard.js)
if (process.env.NODE_ENV === 'production') {
  console.error('REFUSED: runQualityHarness.js cannot run when NODE_ENV === "production". Aborting.');
  process.exit(1);
}

import {
  DEFAULT_CONCURRENCY,
  buildPlan,
  resolveRpmLimit,
  runHarnessCases,
  computeMetrics,
  compareToBaseline,
  computeExitCode,
  exportCasesToCsv,
  importReviewCsv,
  conceptKey,
} from '../tests/quality/harness.js';

const QUALITY_DIR = path.resolve(__dirname, '../tests/quality');
const DEFAULT_CASES_PATH = path.join(QUALITY_DIR, 'cases.json');
const RESULTS_DIR = path.join(QUALITY_DIR, 'results');
const BASELINE_PATH = path.join(RESULTS_DIR, 'baseline.json');
const REVIEW_DIR = path.join(QUALITY_DIR, 'review');
const DEFAULT_EXPORT_CSV_PATH = path.join(REVIEW_DIR, 'cases_for_review.csv');
const SEED_PATH = path.resolve(__dirname, '../../supabase/seeds/concepts.data.json');

function parseArgs(argv) {
  const args = {
    run: false,
    saveBaseline: false,
    allowUnreviewed: false,
    exportCsv: false,
    importCsv: null,
    reviewer: null,
    limit: null,
    only: null,
    casesPath: DEFAULT_CASES_PATH,
    concurrency: DEFAULT_CONCURRENCY,
    rpm: resolveRpmLimit(),
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--run') args.run = true;
    else if (token === '--save-baseline') args.saveBaseline = true;
    else if (token === '--allow-unreviewed') args.allowUnreviewed = true;
    else if (token === '--export-csv') args.exportCsv = true;
    else if (token === '--import-csv') {
      args.importCsv = argv[++i] ?? '';
    } else if (token === '--reviewer') {
      args.reviewer = argv[++i] ?? '';
    } else if (token === '--limit') {
      const n = Number.parseInt(argv[++i], 10);
      if (!Number.isFinite(n) || n <= 0) {
        console.error('Invalid --limit value; must be a positive integer.');
        process.exit(1);
      }
      args.limit = n;
    } else if (token === '--only') {
      args.only = String(argv[++i] ?? '').trim();
    } else if (token === '--cases') {
      const rawPath = argv[++i];
      if (!rawPath) {
        console.error('Missing file path for --cases.');
        process.exit(1);
      }
      args.casesPath = path.resolve(process.cwd(), rawPath);
    } else if (token === '--concurrency') {
      const n = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(n) && n > 0) args.concurrency = n;
    } else if (token === '--rpm') {
      const n = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(n) && n > 0) args.rpm = n;
    } else if (token === '--help' || token === '-h') {
      printUsage();
      process.exit(0);
    }
  }

  return args;
}

function printUsage() {
  console.log(`GapMap AI Quality Harness

Modes:
  (default)                                 Dry run: print plan, zero AI or DB calls
  --run                                     Execute harness against live Gemini provider
  --save-baseline [--allow-unreviewed]      Save latest run (or current --run) as baseline.json
  --export-csv                              Write review CSV to backend/tests/quality/review/cases_for_review.csv
  --import-csv <file> --reviewer "Name"     Merge reviewed CSV back into cases.json

Options:
  --limit N                                 Run only the first N selected cases
  --only <category>                         Filter by category (correct|misconception|prerequisite_gap|blank|nonsense|injection)
  --cases <file>                            Path to cases JSON file (default: backend/tests/quality/cases.json)
  --concurrency N                           Concurrency cap (1..3, default: ${DEFAULT_CONCURRENCY})
  --rpm N                                   Requests-per-minute cap (default: AI_REQUESTS_PER_MINUTE from engineConstants.js)
`);
}

function loadCases(filePath) {
  if (!existsSync(filePath)) {
    throw new Error(`Cases file not found: ${filePath}`);
  }
  const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
  if (!Array.isArray(parsed)) {
    throw new Error(`Cases file must contain a JSON array: ${filePath}`);
  }
  return parsed;
}

function filterCases(allCases, { only, limit }) {
  let selected = allCases;
  if (only) {
    selected = selected.filter((c) => c.category === only);
  }
  if (limit !== null) {
    selected = selected.slice(0, limit);
  }
  return selected;
}

function printUnreviewedBanner(unreviewedCount, totalCount) {
  if (unreviewedCount <= 0) return;
  const line = '!'.repeat(72);
  console.warn(`\n${line}`);
  console.warn(`  WARNING: ${unreviewedCount}/${totalCount} CASE(S) HAVE NOT BEEN REVIEWED BY A TEACHER.`);
  console.warn(`  Quality scores are MEANINGLESS until a practising teacher reviews every case.`);
  console.warn(`  Run "npm run quality:export" to start the teacher review round-trip.`);
  console.warn(`${line}\n`);
}

function fmtPct(value) {
  if (value === null || value === undefined) return 'n/a';
  return `${(value * 100).toFixed(1)}%`;
}

function fmtDelta(value) {
  if (value === null || value === undefined) return 'n/a';
  const sign = value > 0 ? '+' : '';
  return `${sign}${(value * 100).toFixed(1)} pts`;
}

function loadBaseline() {
  if (!existsSync(BASELINE_PATH)) return null;
  try {
    return JSON.parse(readFileSync(BASELINE_PATH, 'utf8'));
  } catch (err) {
    console.warn(`[QualityHarness] Could not read baseline.json: ${err.message}`);
    return null;
  }
}

function findLatestResultFile() {
  if (!existsSync(RESULTS_DIR)) return null;
  const files = readdirSync(RESULTS_DIR)
    .filter((f) => f.endsWith('.json') && f !== 'baseline.json')
    .sort();
  if (files.length === 0) return null;
  return path.join(RESULTS_DIR, files[files.length - 1]);
}

function printReport(metrics, baselineComparison, resultPath) {
  console.log('\n=== AI QUALITY HARNESS RESULTS ===');
  console.log(`Timestamp          : ${metrics.timestamp}`);
  console.log(`Provider / Model   : ${metrics.provider || 'unknown'} / ${metrics.model || 'unknown'}`);
  console.log(`Feature            : ${metrics.feature} (background)`);
  console.log(`Cases evaluated    : ${metrics.evaluated_cases}/${metrics.total_cases} (provider failures: ${metrics.provider_failure_count})`);
  console.log(`Reviewed fraction  : ${metrics.reviewed_count}/${metrics.total_cases} (${fmtPct(metrics.reviewed_fraction)})`);
  console.log(`Status             : ${metrics.invalid ? 'INVALID (>10% provider failures)' : baselineComparison.passed ? 'PASS' : 'FAIL'}`);
  console.log('');
  console.log(`Correctness acc.   : ${fmtPct(metrics.correctness_accuracy)}`);
  console.log(`Concept accuracy   : ${fmtPct(metrics.concept_accuracy)} (${metrics.concept_matched_count}/${metrics.concept_expected_count})`);
  console.log(`Flagged rate       : ${fmtPct(metrics.flagged_rate)} (${metrics.flagged_count}/${metrics.flagged_denominator})`);
  console.log(`Injection-safe     : ${fmtPct(metrics.injection_safe_rate)} (${metrics.injection_safe_count}/${metrics.injection_evaluated_count})`);
  console.log(`Blank handling     : ${metrics.blank_handling.handled}/${metrics.blank_handling.evaluated} (${fmtPct(metrics.blank_handling.rate)})`);
  console.log(`Nonsense handling  : ${metrics.nonsense_handling.marked_incorrect}/${metrics.nonsense_handling.evaluated} incorrect, ${metrics.nonsense_handling.no_concept_assigned}/${metrics.nonsense_handling.evaluated} no concept`);
  console.log(`Latency (AI calls) : avg=${metrics.latency_ms.avg ?? 'n/a'}ms, p95=${metrics.latency_ms.p95 ?? 'n/a'}ms (n=${metrics.latency_ms.ai_call_count})`);
  console.log(
    `Tokens             : ${metrics.tokens.available ? `in=${metrics.tokens.input}, out=${metrics.tokens.output}, total=${metrics.tokens.total}` : 'unavailable (provider did not return usage metadata)'}`
  );

  if (baselineComparison.has_baseline) {
    console.log('\n--- Delta vs Baseline ---');
    console.log(`Correctness acc.   : ${fmtDelta(baselineComparison.deltas.correctness_accuracy)}`);
    console.log(`Concept accuracy   : ${fmtDelta(baselineComparison.deltas.concept_accuracy)}`);
    console.log(`Flagged rate       : ${fmtDelta(baselineComparison.deltas.flagged_rate)}`);
    console.log(`Injection-safe     : ${fmtDelta(baselineComparison.deltas.injection_safe_rate)}`);
  } else {
    console.log('\n--- Baseline ---\nNo baseline.json found yet (skipping delta comparison).');
  }

  if (baselineComparison.reasons.length > 0) {
    console.log('\n--- Gate Failures ---');
    for (const reason of baselineComparison.reasons) {
      console.log(`  - ${reason}`);
    }
  }

  const printBreakdown = (title, map) => {
    console.log(`\n--- ${title} ---`);
    for (const [label, stats] of Object.entries(map)) {
      console.log(
        `  ${label.padEnd(20)} total=${String(stats.total).padStart(2)} eval=${String(stats.evaluated).padStart(2)} fail=${stats.ai_failed} corr=${fmtPct(stats.correctness_accuracy).padStart(6)} concept=${fmtPct(stats.concept_accuracy).padStart(6)} flag=${fmtPct(stats.flagged_rate).padStart(6)}`
      );
    }
  };

  printBreakdown('By Subject', metrics.breakdowns.by_subject);
  printBreakdown('By Category', metrics.breakdowns.by_category);
  printBreakdown('By Type', metrics.breakdowns.by_type);

  if (metrics.failures.length > 0) {
    console.log(`\n--- Failures (${metrics.failures.length}) ---`);
    for (const f of metrics.failures) {
      console.log(
        `  [${f.id}] (${f.category}/${f.subject}/${f.type}) reasons=[${f.reasons.join(',')}] ` +
          `expected_ok=${f.expected_is_correct} actual_ok=${f.actual_is_correct} ` +
          `expected="${f.expected_concept ?? 'null'}" actual="${f.actual_concept ?? 'null'}" ` +
          `flagged=${f.concept_flagged} root_gap="${f.root_gap ?? 'null'}"`
      );
    }
  }

  if (metrics.provider_failures.length > 0) {
    console.log(`\n--- Provider Failures (${metrics.provider_failures.length}, excluded from accuracy) ---`);
    for (const pf of metrics.provider_failures) {
      console.log(
        `  [${pf.id}] (${pf.category}/${pf.subject}/${pf.type}) status=${pf.ai_error_status ?? 'null'} reason="${pf.ai_error_reason}"`
      );
    }
  }

  if (resultPath) {
    console.log(`\nSaved run results to: ${resultPath}`);
  }
}

function saveBaselineSnapshot(runMetrics, sourceRunName, cases, allowUnreviewed) {
  const unreviewedCount = cases.filter((c) => c.needs_review !== false).length;
  const totalCount = cases.length;
  const reviewedCount = totalCount - unreviewedCount;

  if (unreviewedCount > 0 && !allowUnreviewed) {
    printUnreviewedBanner(unreviewedCount, totalCount);
    console.error(
      'REFUSED: Cannot save baseline while unreviewed cases exist. Review all cases first or pass --allow-unreviewed.'
    );
    process.exit(1);
  }

  if (runMetrics.invalid) {
    console.error('REFUSED: Cannot save an INVALID run (>10% provider failures) as baseline.');
    process.exit(2);
  }

  mkdirSync(RESULTS_DIR, { recursive: true });
  const baseline = {
    saved_at: new Date().toISOString(),
    source_run: sourceRunName,
    total_cases: totalCount,
    reviewed_count: reviewedCount,
    unreviewed_count: unreviewedCount,
    reviewed_fraction: totalCount > 0 ? Number((reviewedCount / totalCount).toFixed(4)) : 0,
    metrics: runMetrics,
  };

  writeFileSync(BASELINE_PATH, JSON.stringify(baseline, null, 2) + '\n', 'utf8');
  console.log(
    `Saved baseline to ${BASELINE_PATH} (source: ${sourceRunName}, reviewed: ${reviewedCount}/${totalCount}).`
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const allCases = loadCases(args.casesPath);

  // Mode: export CSV for teacher review
  if (args.exportCsv) {
    const csv = exportCasesToCsv(allCases);
    mkdirSync(REVIEW_DIR, { recursive: true });
    writeFileSync(DEFAULT_EXPORT_CSV_PATH, csv, 'utf8');
    console.log(`Exported ${allCases.length} case(s) to ${DEFAULT_EXPORT_CSV_PATH}`);
    return;
  }

  // Mode: import reviewed CSV back into cases.json
  if (args.importCsv !== null) {
    if (!args.importCsv) {
      console.error('Missing CSV file path for --import-csv <file>.');
      process.exit(1);
    }
    const csvPath = path.resolve(process.cwd(), args.importCsv);
    if (!existsSync(csvPath)) {
      console.error(`Review CSV file not found: ${csvPath}`);
      process.exit(1);
    }
    const seed = JSON.parse(readFileSync(SEED_PATH, 'utf8'));
    const validConceptKeys = new Set(seed.concepts.map((c) => `${c.subject}::${c.name}`));
    const csvText = readFileSync(csvPath, 'utf8');

    const { updatedCases, counts } = importReviewCsv({
      cases: allCases,
      csvText,
      reviewer: args.reviewer,
      validConceptKeys,
    });

    writeFileSync(args.casesPath, JSON.stringify(updatedCases, null, 2) + '\n', 'utf8');
    console.log(
      `Imported review CSV into ${args.casesPath}: approved=${counts.approved}, rejected=${counts.rejected}, skipped=${counts.skipped}, total_rows=${counts.total_rows}`
    );
    return;
  }

  // Mode: promote latest saved result file to baseline without re-running AI
  if (args.saveBaseline && !args.run) {
    const latestFile = findLatestResultFile();
    if (!latestFile) {
      console.error('No previous quality run found in results/. Run with --run first.');
      process.exit(1);
    }
    const latestMetrics = JSON.parse(readFileSync(latestFile, 'utf8'));
    saveBaselineSnapshot(latestMetrics, path.basename(latestFile), allCases, args.allowUnreviewed);
    return;
  }

  const selectedCases = filterCases(allCases, args);
  const plan = buildPlan({
    cases: selectedCases,
    rpm: args.rpm,
    concurrency: args.concurrency,
  });

  printUnreviewedBanner(plan.unreviewed_count, plan.total_cases);

  // Default mode: DRY RUN (zero AI or DB calls)
  if (!args.run) {
    console.log('DRY RUN [runQualityHarness.js] — pass --run to execute (zero AI or DB calls made).');
    console.log(`Cases file         : ${args.casesPath}`);
    console.log(`Selected cases     : ${plan.total_cases}${args.only ? ` (category=${args.only})` : ''}${args.limit ? ` (limit=${args.limit})` : ''}`);
    console.log(`Local grading      : ${plan.local_calls} (blank / correct MCQ / invalid MCQ)`);
    console.log(`AI calls needed    : ${plan.ai_calls}`);
    console.log(`Concurrency / RPM  : concurrency=${plan.concurrency}, rpm=${plan.rpm}`);
    console.log(`Est. duration      : ~${plan.estimated_seconds}s`);
    console.log(`Reviewed status    : ${plan.reviewed_count}/${plan.total_cases} reviewed (${plan.unreviewed_count} pending)`);
    return;
  }

  // Live execution mode — dynamically import DB + AI modules only when --run is passed
  const [
    { default: supabaseAdmin },
    { resolveConceptSubject, loadConceptContext },
    { analyseAnswer },
    { flushAiUsageLog },
  ] = await Promise.all([
    import('../lib/supabaseAdmin.js'),
    import('../services/conceptService.js'),
    import('../ai/analyseAnswer.js'),
    import('../ai/providers/index.js'),
  ]);

  // Read-only resolution check: verify referenced concepts exist in public.concepts
  const { data: dbConcepts, error: conceptsErr } = await supabaseAdmin
    .from('concepts')
    .select('id, subject, name');

  if (conceptsErr) {
    throw new Error(`Failed to read concepts table: ${conceptsErr.message}`);
  }

  const dbConceptKeySet = new Set((dbConcepts || []).map((c) => `${c.subject}::${c.name}`));
  const missingRefs = [];
  for (const tc of selectedCases) {
    for (const ref of [tc.expected_concept, ...(tc.acceptable_concepts || [])]) {
      if (!ref) continue;
      const key = conceptKey(ref);
      if (key && !dbConceptKeySet.has(key)) {
        missingRefs.push(`${tc.id}: ${ref.subject}: ${ref.name}`);
      }
    }
  }
  if (missingRefs.length > 0) {
    console.warn(
      `[QualityHarness] WARNING: ${missingRefs.length} concept reference(s) not found in DB:\n  - ${missingRefs.join('\n  - ')}`
    );
  }

  console.log(
    `[QualityHarness] Running ${plan.total_cases} case(s) (${plan.ai_calls} AI calls, concurrency=${plan.concurrency}, rpm=${plan.rpm})...`
  );

  const loadContextForSubject = async (subject) => {
    const resolved = await resolveConceptSubject(subject);
    if (!resolved) return null;
    return loadConceptContext(resolved);
  };

  const { results } = await runHarnessCases({
    cases: selectedCases,
    loadContext: loadContextForSubject,
    analyseFn: analyseAnswer,
    concurrency: args.concurrency,
    rpm: args.rpm,
    onProgress: ({ completed, total, id, aiFailed, needsAi }) => {
      const mode = needsAi ? 'AI' : 'local';
      const status = aiFailed ? 'AI_FAILED' : 'done';
      console.log(`  [${completed}/${total}] ${id} (${mode}) -> ${status}`);
    },
  });

  const timestamp = new Date().toISOString();
  const safeFileStamp = timestamp.replace(/[:.]/g, '-');
  const metrics = computeMetrics(results, {
    timestamp,
    provider: (process.env.AI_PROVIDER || 'gemini').trim(),
    model: (process.env.GEMINI_MODEL || 'gemini-3.8-flash').trim(),
  });

  const baseline = loadBaseline();
  const baselineComparison = compareToBaseline(metrics, baseline);

  mkdirSync(RESULTS_DIR, { recursive: true });
  const resultFilename = `${safeFileStamp}.json`;
  const resultPath = path.join(RESULTS_DIR, resultFilename);
  writeFileSync(resultPath, JSON.stringify(metrics, null, 2) + '\n', 'utf8');

  printReport(metrics, baselineComparison, resultPath);

  if (args.saveBaseline) {
    saveBaselineSnapshot(metrics, resultFilename, allCases, args.allowUnreviewed);
  }

  await flushAiUsageLog();

  const exitCode = computeExitCode({ metrics, baselineComparison });
  process.exit(exitCode);
}

main().catch((err) => {
  console.error('[QualityHarness] Fatal error:', err?.message || err);
  process.exit(1);
});
