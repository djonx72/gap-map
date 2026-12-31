import { requireSafeRun } from './_guard.js';
import { summarizeUsage } from './usageReportMath.js';

const cli = parseArgs(process.argv.slice(2));

requireSafeRun({
  scriptName: 'aiUsageReport.mjs',
  summary: 'Reads aggregate ai_usage_log token usage and estimates a cohort average. Read-only.',
});

if (cli.help) {
  printHelp();
  process.exit(0);
}

const { default: supabaseAdmin } = await import('../lib/supabaseAdmin.js');
const students = cli.students ?? await countActiveEnrolledStudents(supabaseAdmin);

const since = new Date(Date.now() - cli.days * 86400000).toISOString();
const { data: rows, error } = await supabaseAdmin
  .from('ai_usage_log')
  .select('feature, model, outcome, prompt_tokens, completion_tokens, thinking_tokens, created_at')
  .gte('created_at', since);

if (error) {
  console.error('Failed to read ai_usage_log:', error.message);
  process.exit(1);
}

const summary = summarizeUsage(rows || [], {
  students,
  inputRate: cli.inputRate,
  outputRate: cli.outputRate,
  now: new Date(),
});

console.log(`\nAI Usage Report (last ${cli.days} days, ${summary.calls} calls):`);
console.log(`Total tokens: prompt=${summary.promptTokens}, completion=${summary.completionTokens}, thinking=${summary.thinkingTokens}`);
for (const model of summary.models) {
  const cost = model.costUsd === null ? 'unavailable (unknown model rate)' : formatUsd(model.costUsd);
  console.log(`  - ${model.model}: calls=${model.calls}, tokens=${model.tokens}, estimated_cost_usd=${cost}`);
}
if (summary.totalCostUsd !== null) console.log(`Total estimated cost: $${formatUsd(summary.totalCostUsd)} USD`);
if (summary.cohortAverageCostUsd !== null) {
  const source = cli.students === null ? 'active enrollments' : 'supplied cohort size';
  console.log(`Cohort average cost per student (${students} students, ${source}): $${formatUsd(summary.cohortAverageCostUsd)} USD`);
  console.log('Estimate uses current standard paid-tier token rates and divides aggregate usage evenly; it is not individual student attribution.');
} else {
  console.log('Cost per student unavailable: pass --students <positive integer>.');
}
console.log('Student IDs are counted transiently in memory only; they are not logged, stored, or sent to AI.');

async function countActiveEnrolledStudents(db) {
  const studentIds = new Set();
  for (let start = 0; ; start += 1000) {
    const { data, error } = await db
      .from('class_enrollments')
      .select('student_id, classes!inner(id,deleted_at)')
      .is('classes.deleted_at', null)
      .range(start, start + 999);
    if (error) throw new Error(`Failed to count active enrolled students: ${error.message}`);
    for (const row of data || []) studentIds.add(row.student_id);
    if (!data || data.length < 1000) return studentIds.size;
  }
}

function parseArgs(args) {
  const values = { days: 30, students: null, inputRate: null, outputRate: null, help: false };
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--confirm') continue;
    else if (arg === '--help' || arg === '-h') values.help = true;
    else if (arg === '--students') values.students = parsePositiveInt(args[++i], '--students');
    else if (arg === '--days') values.days = parsePositiveInt(args[++i], '--days');
    else if (arg === '--input-usd-per-million') values.inputRate = parseNonNegativeNumber(args[++i], arg);
    else if (arg === '--output-usd-per-million') values.outputRate = parseNonNegativeNumber(args[++i], arg);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (values.days > 90) throw new Error('--days must be between 1 and 90.');
  if ((values.inputRate === null) !== (values.outputRate === null)) {
    throw new Error('Pass both input and output token rates, or neither.');
  }
  return values;
}

function parsePositiveInt(raw, name) {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new Error(`${name} must be a positive integer.`);
  return n;
}

function parseNonNegativeNumber(raw, name) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${name} must be a non-negative number.`);
  return n;
}

function formatUsd(value) {
  return Number(value).toFixed(6);
}

function printHelp() {
  console.log(`Usage: node scripts/aiUsageReport.mjs --confirm [options]

Options:
  --days <1..90>                 Usage window (default: 30)
  --students <count>             Override active-enrollment cohort size
  --input-usd-per-million <rate>  Override paid-tier input rate for every model
  --output-usd-per-million <rate> Override paid-tier output rate for every model

Default standard paid-tier rates are selected for gemini-3.8-flash by date.
Other model names require explicit rate overrides. The estimate is an even
cohort average, never individual student attribution.`);
}

