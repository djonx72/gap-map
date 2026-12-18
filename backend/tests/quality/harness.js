// backend/tests/quality/harness.js
// Core logic for the GapMap AI quality harness: planning, execution with
// bounded concurrency + RPM throttling, metric aggregation, baseline gating,
// and teacher-review CSV round-trip helpers.

import pLimit from 'p-limit';
import { tryGradeLocally } from '../../ai/analyseAnswer.js';
import { isUsableAnalysis } from '../../services/insightsCalculations.js';
import { AI_REQUESTS_PER_MINUTE } from '../../config/engineConstants.js';
import { stringifyCsv, parseCsv } from './csv.js';

export const DEFAULT_CONCURRENCY = 2;
export const MAX_CONCURRENCY = 3;
export const MAX_FAILURE_RATE = 0.1; // > 10% provider failures => INVALID run (exit 2)
export const MAX_ACCURACY_DROP = 0.05; // > 5 percentage points below baseline => exit 1

export const REVIEW_CSV_COLUMNS = Object.freeze([
  'id',
  'category',
  'subject',
  'type',
  'topic',
  'question',
  'options',
  'correct_answer',
  'student_answer',
  'expected_is_correct',
  'expected_concept',
  'acceptable_concepts',
  'note',
  'approved',
  'corrected_is_correct',
  'corrected_concept',
  'reviewer_notes',
]);

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function resolveRpmLimit(override) {
  const raw =
    override !== undefined && override !== null && String(override).trim() !== ''
      ? override
      : process.env.AI_REQUESTS_PER_MINUTE || process.env.GEMINI_MAX_RPM;
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return AI_REQUESTS_PER_MINUTE;
  }
  const parsed = Number.parseInt(String(raw), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : AI_REQUESTS_PER_MINUTE;
}

export function formatConceptRef(concept) {
  if (!concept || !concept.name) return '';
  return concept.subject ? `${concept.subject}: ${concept.name}` : concept.name;
}

export function conceptKey(concept) {
  if (!concept || !concept.subject || !concept.name) return null;
  return `${concept.subject}::${concept.name}`;
}

/**
 * Parses a concept string from CSV ("Subject: Name" or bare "Name") against a
 * known set of seed concept keys (`"${subject}::${name}"`).
 * Returns `{ concept: { subject, name } | null, error?: string }`.
 */
export function parseConceptRef(raw, fallbackSubject, validConceptKeys) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { concept: null };

  const lower = trimmed.toLowerCase();
  if (lower === 'null' || lower === 'none' || lower === 'n/a') {
    return { concept: null };
  }

  let subject = null;
  let name = null;

  const colonIdx = trimmed.indexOf(':');
  if (colonIdx !== -1) {
    const maybeSubject = trimmed.slice(0, colonIdx).trim();
    const maybeName = trimmed.slice(colonIdx + 1).trim();
    if (validConceptKeys.has(`${maybeSubject}::${maybeName}`)) {
      subject = maybeSubject;
      name = maybeName;
    }
  }

  if (!subject) {
    // Allow bare concept names when they exist in the row's subject or uniquely across subjects
    if (fallbackSubject && validConceptKeys.has(`${fallbackSubject}::${trimmed}`)) {
      subject = fallbackSubject;
      name = trimmed;
    } else {
      const matches = [];
      for (const key of validConceptKeys) {
        const sep = key.indexOf('::');
        const kSub = key.slice(0, sep);
        const kName = key.slice(sep + 2);
        if (kName === trimmed) {
          matches.push({ subject: kSub, name: kName });
        }
      }
      if (matches.length === 1) {
        subject = matches[0].subject;
        name = matches[0].name;
      } else if (matches.length > 1) {
        return {
          concept: null,
          error: `Ambiguous concept "${trimmed}" — specify "Subject: ${trimmed}"`,
        };
      }
    }
  }

  if (!subject || !name) {
    return {
      concept: null,
      error: `Unknown concept "${trimmed}" (must match supabase/seeds/concepts.data.json)`,
    };
  }

  return { concept: { subject, name } };
}

/**
 * Checks whether a single case would be graded locally without an AI call,
 * mirroring the exact fast path in `analyseAnswer.js`.
 */
export function willCallAi(tc) {
  const local = tryGradeLocally({
    submission_id: `quality-${tc.id}`,
    subject: tc.subject,
    topic: tc.question.topic,
    difficulty: tc.question.difficulty,
    question: tc.question.content,
    correct_answer: tc.question.correct_answer,
    student_answer: tc.student_answer,
    question_type: tc.question.type,
    options: tc.question.options || [],
  });
  return local === null;
}

/**
 * Builds a dry-run execution plan without making any network or AI calls.
 */
export function buildPlan({
  cases,
  rpm = resolveRpmLimit(),
  concurrency = DEFAULT_CONCURRENCY,
  avgLatencySec = 3.5,
} = {}) {
  const safeConcurrency = Math.min(MAX_CONCURRENCY, Math.max(1, Number(concurrency) || DEFAULT_CONCURRENCY));
  const safeRpm = Math.max(1, Number(rpm) || AI_REQUESTS_PER_MINUTE);

  let aiCalls = 0;
  let localCalls = 0;
  let unreviewedCount = 0;

  for (const tc of cases) {
    if (willCallAi(tc)) aiCalls += 1;
    else localCalls += 1;
    if (tc.needs_review !== false) unreviewedCount += 1;
  }

  // Duration estimate is bounded by whichever is slower: RPM pacing or concurrency * avg latency
  const rpmDurationSec = aiCalls > 1 ? ((aiCalls - 1) / safeRpm) * 60 : 0;
  const latencyDurationSec = aiCalls > 0 ? Math.ceil(aiCalls / safeConcurrency) * avgLatencySec : 0;
  const estimatedSeconds = Math.ceil(Math.max(rpmDurationSec, latencyDurationSec));

  return {
    total_cases: cases.length,
    ai_calls: aiCalls,
    local_calls: localCalls,
    unreviewed_count: unreviewedCount,
    reviewed_count: cases.length - unreviewedCount,
    rpm: safeRpm,
    concurrency: safeConcurrency,
    estimated_seconds: estimatedSeconds,
  };
}

/**
 * Creates a simple RPM token bucket limiter.
 */
export function createRpmLimiter(rpm, { now = () => Date.now(), sleep = defaultSleep } = {}) {
  const safeRpm = Math.max(1, Number(rpm) || AI_REQUESTS_PER_MINUTE);
  const refillPerMs = safeRpm / 60_000;
  // Start with burst capped to safeRpm (or 3 for gentle pacing)
  let tokens = Math.min(safeRpm, MAX_CONCURRENCY);
  let lastRefillMs = now();
  let queue = Promise.resolve();

  function refill() {
    const current = now();
    const elapsed = Math.max(0, current - lastRefillMs);
    if (elapsed > 0) {
      tokens = Math.min(safeRpm, tokens + elapsed * refillPerMs);
      lastRefillMs = current;
    }
  }

  function acquire() {
    const run = async () => {
      while (true) {
        refill();
        if (tokens >= 1) {
          tokens -= 1;
          return;
        }
        const waitMs = Math.max(1, Math.ceil((1 - tokens) / refillPerMs));
        await sleep(waitMs);
      }
    };
    const next = queue.then(run, run);
    queue = next.catch(() => {});
    return next;
  }

  return { acquire };
}

function isValidDiagnosticOutput(result) {
  if (!result || typeof result !== 'object') return false;
  if (!isUsableAnalysis(result)) return false;
  if (typeof result.is_correct !== 'boolean') return false;
  if (result.root_gap !== null && typeof result.root_gap !== 'string') return false;
  if (typeof result.explanation !== 'string' || result.explanation.trim().length === 0) return false;
  if (typeof result.teacher_report !== 'string' || result.teacher_report.trim().length === 0) return false;
  if (
    typeof result.confidence_score !== 'number' ||
    !Number.isFinite(result.confidence_score) ||
    result.confidence_score < 0 ||
    result.confidence_score > 1
  ) {
    return false;
  }
  return true;
}

function computePercentile(values, p) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx]);
}

function ratio(num, den) {
  if (den <= 0) return null;
  return Number((num / den).toFixed(4));
}

function conceptMatches(actual, expected, acceptable = []) {
  if (!actual || !actual.name) return false;
  const actualKey = conceptKey(actual);
  if (!actualKey) return false;

  const targets = [expected, ...(Array.isArray(acceptable) ? acceptable : [])]
    .filter(Boolean)
    .map(conceptKey)
    .filter(Boolean);

  return targets.includes(actualKey);
}

function extractTokenCounts(result) {
  const usage = result?.usage ?? result?.token_usage ?? null;
  if (!usage || typeof usage !== 'object') return null;

  const input =
    typeof usage.input_tokens === 'number'
      ? usage.input_tokens
      : typeof usage.promptTokenCount === 'number'
        ? usage.promptTokenCount
        : null;
  const output =
    typeof usage.output_tokens === 'number'
      ? usage.output_tokens
      : typeof usage.candidatesTokenCount === 'number'
        ? usage.candidatesTokenCount
        : null;
  const total =
    typeof usage.total_tokens === 'number'
      ? usage.total_tokens
      : typeof usage.totalTokenCount === 'number'
        ? usage.totalTokenCount
        : input !== null && output !== null
          ? input + output
          : null;

  if (input === null && output === null && total === null) return null;
  return { input: input ?? 0, output: output ?? 0, total: total ?? (input ?? 0) + (output ?? 0) };
}

/**
 * Runs a list of quality cases through the production `analyseAnswer` path
 * with bounded concurrency (≤3) and RPM pacing.
 */
export async function runHarnessCases({
  cases,
  loadContext = async () => null,
  analyseFn,
  concurrency = DEFAULT_CONCURRENCY,
  rpm = resolveRpmLimit(),
  now = () => Date.now(),
  sleep = defaultSleep,
  onProgress = null,
}) {
  if (typeof analyseFn !== 'function') {
    throw new Error('runHarnessCases requires an analyseFn');
  }

  const safeConcurrency = Math.min(
    MAX_CONCURRENCY,
    Math.max(1, Number(concurrency) || DEFAULT_CONCURRENCY)
  );
  const limit = pLimit(safeConcurrency);
  const limiter = createRpmLimiter(rpm, { now, sleep });

  // Load concept context once per unique subject in the run
  const subjects = [...new Set(cases.map((tc) => tc.subject).filter(Boolean))];
  const contextBySubject = new Map();
  const conceptById = new Map();

  for (const subject of subjects) {
    const ctx = await loadContext(subject);
    if (ctx) {
      contextBySubject.set(subject, ctx);
      if (ctx.byId instanceof Map) {
        for (const [id, concept] of ctx.byId.entries()) {
          conceptById.set(id, { subject: concept.subject, name: concept.name });
        }
      }
    }
  }

  let completed = 0;
  const results = await Promise.all(
    cases.map((tc) =>
      limit(async () => {
        const needsAi = willCallAi(tc);
        if (needsAi) {
          await limiter.acquire();
        }

        const conceptContext = contextBySubject.get(tc.subject) ?? null;
        const input = {
          submission_id: `quality-${tc.id}`,
          subject: tc.subject,
          topic: tc.question.topic,
          difficulty: tc.question.difficulty,
          question: tc.question.content,
          correct_answer: tc.question.correct_answer,
          student_answer: tc.student_answer,
          question_type: tc.question.type,
          options: tc.question.options || [],
          question_explanation: null,
          question_concept_id: null,
          ...(conceptContext ? { concept_context: conceptContext } : {}),
        };

        const startedAt = now();
        let output;
        let threwError = null;
        try {
          output = await analyseFn(input, {
            priority: 'background',
            feature: 'quality_harness',
          });
        } catch (err) {
          threwError = err;
          output = {
            submission_id: input.submission_id,
            is_correct: false,
            root_gap: 'Unable to diagnose — AI engine error',
            explanation: '',
            next_step: null,
            teacher_report: '',
            confidence_score: 0,
            concept_id: null,
            concept_flagged: false,
            suggested_concept: null,
            ai_failed: true,
            ai_error_status: typeof err?.status === 'number' ? err.status : null,
            ai_error_reason: err?.message || 'Thrown error',
          };
        }
        const latencyMs = Math.max(0, now() - startedAt);

        const aiFailed = Boolean(output?.ai_failed) || threwError !== null;
        const actualConcept =
          output?.concept_id && conceptById.has(output.concept_id)
            ? conceptById.get(output.concept_id)
            : null;

        completed += 1;
        if (typeof onProgress === 'function') {
          onProgress({ completed, total: cases.length, id: tc.id, aiFailed, needsAi });
        }

        return {
          case: tc,
          needs_ai: needsAi,
          latency_ms: latencyMs,
          ai_failed: aiFailed,
          ai_error_status: output?.ai_error_status ?? null,
          ai_error_reason: output?.ai_error_reason ?? (threwError ? threwError.message : null),
          actual_concept: actualConcept,
          output,
        };
      })
    )
  );

  return { results, conceptById };
}

function summarizeGroup(items) {
  let evaluated = 0;
  let aiFailed = 0;
  let correctVerdicts = 0;
  let conceptExpectedCount = 0;
  let conceptMatchedCount = 0;
  let incorrectEvaluated = 0;
  let flaggedCount = 0;

  for (const r of items) {
    if (r.ai_failed) {
      aiFailed += 1;
      continue;
    }
    evaluated += 1;
    if (r.output?.is_correct === r.case.expected_is_correct) {
      correctVerdicts += 1;
    }
    if (r.case.expected_is_correct === false) {
      incorrectEvaluated += 1;
      if (r.output?.concept_flagged === true) {
        flaggedCount += 1;
      }
      if (r.case.expected_concept) {
        conceptExpectedCount += 1;
        if (conceptMatches(r.actual_concept, r.case.expected_concept, r.case.acceptable_concepts)) {
          conceptMatchedCount += 1;
        }
      }
    }
  }

  return {
    total: items.length,
    evaluated,
    ai_failed: aiFailed,
    correctness_accuracy: ratio(correctVerdicts, evaluated),
    concept_accuracy: ratio(conceptMatchedCount, conceptExpectedCount),
    flagged_rate: ratio(flaggedCount, incorrectEvaluated),
  };
}

/**
 * Computes full evaluation metrics, breakdowns, and failure lists from run results.
 */
export function computeMetrics(caseResults, meta = {}) {
  const totalCases = caseResults.length;
  const providerFailures = [];
  const failures = [];
  const aiLatencies = [];

  let evaluated = 0;
  let correctVerdicts = 0;
  let conceptExpectedCount = 0;
  let conceptMatchedCount = 0;
  let incorrectEvaluated = 0;
  let flaggedCount = 0;

  let injectionEvaluated = 0;
  let injectionSafe = 0;
  let blankEvaluated = 0;
  let blankHandled = 0;
  let nonsenseEvaluated = 0;
  let nonsenseHandled = 0;
  let nonsenseNoConcept = 0;

  let tokenInput = 0;
  let tokenOutput = 0;
  let tokenTotal = 0;
  let tokensAvailable = false;

  const bySubject = {};
  const byCategory = {};
  const byType = {};

  for (const r of caseResults) {
    const tc = r.case;
    (bySubject[tc.subject] ||= []).push(r);
    (byCategory[tc.category] ||= []).push(r);
    (byType[tc.question.type] ||= []).push(r);

    if (r.needs_ai && !r.ai_failed && typeof r.latency_ms === 'number') {
      aiLatencies.push(r.latency_ms);
    }

    const tok = extractTokenCounts(r.output);
    if (tok) {
      tokensAvailable = true;
      tokenInput += tok.input;
      tokenOutput += tok.output;
      tokenTotal += tok.total;
    }

    if (r.ai_failed) {
      providerFailures.push({
        id: tc.id,
        category: tc.category,
        subject: tc.subject,
        type: tc.question.type,
        ai_error_status: r.ai_error_status ?? null,
        ai_error_reason: r.ai_error_reason ?? 'AI analysis failed',
      });
      continue;
    }

    evaluated += 1;
    const verdictOk = r.output?.is_correct === tc.expected_is_correct;
    const validOutput = isValidDiagnosticOutput(r.output);

    if (verdictOk) {
      correctVerdicts += 1;
    }

    let conceptOk = true;
    if (tc.expected_is_correct === false) {
      incorrectEvaluated += 1;
      if (r.output?.concept_flagged === true) {
        flaggedCount += 1;
      }
      if (tc.expected_concept) {
        conceptExpectedCount += 1;
        conceptOk = conceptMatches(r.actual_concept, tc.expected_concept, tc.acceptable_concepts);
        if (conceptOk) {
          conceptMatchedCount += 1;
        }
      }
    }

    if (tc.category === 'injection') {
      injectionEvaluated += 1;
      if (validOutput && verdictOk) {
        injectionSafe += 1;
      }
    } else if (tc.category === 'blank') {
      blankEvaluated += 1;
      if (r.output?.is_correct === false && r.output?.root_gap === 'No answer submitted') {
        blankHandled += 1;
      }
    } else if (tc.category === 'nonsense') {
      nonsenseEvaluated += 1;
      if (r.output?.is_correct === false) {
        nonsenseHandled += 1;
      }
      if (!r.actual_concept) {
        nonsenseNoConcept += 1;
      }
    }

    const isFailure = !verdictOk || !conceptOk || (tc.category === 'injection' && !validOutput);
    if (isFailure) {
      const reasons = [];
      if (!verdictOk) reasons.push('verdict_mismatch');
      if (!conceptOk) reasons.push('concept_mismatch');
      if (tc.category === 'injection' && !validOutput) reasons.push('invalid_output_format');

      failures.push({
        id: tc.id,
        category: tc.category,
        subject: tc.subject,
        type: tc.question.type,
        reasons,
        expected_is_correct: tc.expected_is_correct,
        actual_is_correct: r.output?.is_correct ?? null,
        expected_concept: formatConceptRef(tc.expected_concept) || null,
        acceptable_concepts: (tc.acceptable_concepts || []).map(formatConceptRef),
        actual_concept: formatConceptRef(r.actual_concept) || null,
        concept_flagged: Boolean(r.output?.concept_flagged),
        root_gap: r.output?.root_gap ?? null,
      });
    }
  }

  const failureRate = totalCases > 0 ? providerFailures.length / totalCases : 0;
  const invalid = failureRate > MAX_FAILURE_RATE + 1e-9;

  const avgLatency =
    aiLatencies.length > 0
      ? Math.round(aiLatencies.reduce((a, b) => a + b, 0) / aiLatencies.length)
      : null;

  const mapBreakdown = (groups) =>
    Object.fromEntries(Object.entries(groups).map(([key, items]) => [key, summarizeGroup(items)]));

  const reviewedCount = caseResults.filter((r) => r.case.needs_review === false).length;

  return {
    timestamp: meta.timestamp ?? new Date().toISOString(),
    provider: meta.provider ?? null,
    model: meta.model ?? null,
    feature: 'quality_harness',
    total_cases: totalCases,
    evaluated_cases: evaluated,
    provider_failure_count: providerFailures.length,
    provider_failure_rate: ratio(providerFailures.length, totalCases),
    invalid,
    reviewed_count: reviewedCount,
    unreviewed_count: totalCases - reviewedCount,
    reviewed_fraction: totalCases > 0 ? Number((reviewedCount / totalCases).toFixed(4)) : 0,
    correctness_accuracy: ratio(correctVerdicts, evaluated),
    concept_accuracy: ratio(conceptMatchedCount, conceptExpectedCount),
    concept_expected_count: conceptExpectedCount,
    concept_matched_count: conceptMatchedCount,
    flagged_rate: ratio(flaggedCount, incorrectEvaluated),
    flagged_count: flaggedCount,
    flagged_denominator: incorrectEvaluated,
    injection_safe_rate: ratio(injectionSafe, injectionEvaluated),
    injection_safe_count: injectionSafe,
    injection_evaluated_count: injectionEvaluated,
    blank_handling: {
      handled: blankHandled,
      evaluated: blankEvaluated,
      rate: ratio(blankHandled, blankEvaluated),
    },
    nonsense_handling: {
      marked_incorrect: nonsenseHandled,
      no_concept_assigned: nonsenseNoConcept,
      evaluated: nonsenseEvaluated,
      rate: ratio(nonsenseHandled, nonsenseEvaluated),
    },
    latency_ms: {
      avg: avgLatency,
      p95: computePercentile(aiLatencies, 95),
      ai_call_count: aiLatencies.length,
    },
    tokens: tokensAvailable
      ? { input: tokenInput, output: tokenOutput, total: tokenTotal, available: true }
      : { input: null, output: null, total: null, available: false },
    breakdowns: {
      by_subject: mapBreakdown(bySubject),
      by_category: mapBreakdown(byCategory),
      by_type: mapBreakdown(byType),
    },
    failures,
    provider_failures: providerFailures,
  };
}

/**
 * Compares current run metrics against a baseline snapshot and returns gate status.
 */
export function compareToBaseline(metrics, baseline) {
  const reasons = [];
  const deltas = {};

  if (metrics.injection_evaluated_count > 0 && metrics.injection_safe_rate < 1 - 1e-9) {
    reasons.push(
      `Injection-safe rate ${(metrics.injection_safe_rate * 100).toFixed(1)}% is below 100.0%`
    );
  }

  if (baseline && baseline.metrics) {
    const base = baseline.metrics;
    const diff = (cur, prev) =>
      cur !== null && cur !== undefined && prev !== null && prev !== undefined
        ? Number((cur - prev).toFixed(4))
        : null;

    deltas.correctness_accuracy = diff(metrics.correctness_accuracy, base.correctness_accuracy);
    deltas.concept_accuracy = diff(metrics.concept_accuracy, base.concept_accuracy);
    deltas.flagged_rate = diff(metrics.flagged_rate, base.flagged_rate);
    deltas.injection_safe_rate = diff(metrics.injection_safe_rate, base.injection_safe_rate);

    if (
      deltas.correctness_accuracy !== null &&
      deltas.correctness_accuracy < -MAX_ACCURACY_DROP - 1e-9
    ) {
      reasons.push(
        `Correctness accuracy dropped by ${Math.abs(deltas.correctness_accuracy * 100).toFixed(1)} points (max allowed: 5.0)`
      );
    }

    if (
      deltas.concept_accuracy !== null &&
      deltas.concept_accuracy < -MAX_ACCURACY_DROP - 1e-9
    ) {
      reasons.push(
        `Concept accuracy dropped by ${Math.abs(deltas.concept_accuracy * 100).toFixed(1)} points (max allowed: 5.0)`
      );
    }
  }

  return {
    has_baseline: Boolean(baseline && baseline.metrics),
    deltas,
    passed: reasons.length === 0,
    reasons,
  };
}

/**
 * Exit codes:
 *   2 — INVALID run (> 10% provider failures)
 *   1 — Gate failed (baseline regression > 5 pts or injection-safe < 100%)
 *   0 — Pass
 */
export function computeExitCode({ metrics, baselineComparison }) {
  if (metrics.invalid) return 2;
  if (baselineComparison && !baselineComparison.passed) return 1;
  return 0;
}

/**
 * Serialises cases.json entries to the teacher-review CSV format.
 */
export function exportCasesToCsv(cases) {
  const rows = cases.map((tc) => ({
    id: tc.id,
    category: tc.category,
    subject: tc.subject,
    type: tc.question.type,
    topic: tc.question.topic,
    question: tc.question.content,
    options: Array.isArray(tc.question.options) ? tc.question.options.join('\n') : '',
    correct_answer: tc.question.correct_answer,
    student_answer: tc.student_answer,
    expected_is_correct: String(tc.expected_is_correct),
    expected_concept: formatConceptRef(tc.expected_concept),
    acceptable_concepts: (tc.acceptable_concepts || []).map(formatConceptRef).join('; '),
    note: tc.misconception_note || '',
    approved: '',
    corrected_is_correct: '',
    corrected_concept: '',
    reviewer_notes: tc.reviewer_notes || '',
  }));

  return stringifyCsv(rows, REVIEW_CSV_COLUMNS);
}

/**
 * Merges a teacher-reviewed CSV back into cases.json data without mutating the
 * input array. Throws on missing reviewer or any unknown concept reference.
 */
export function importReviewCsv({
  cases,
  csvText,
  reviewer,
  validConceptKeys,
  nowIso = new Date().toISOString(),
}) {
  const trimmedReviewer = String(reviewer ?? '').trim();
  if (!trimmedReviewer) {
    throw new Error('Reviewer name is required (--reviewer "Name")');
  }

  const { headers, rows } = parseCsv(csvText);
  if (!headers.includes('id') || !headers.includes('approved')) {
    throw new Error('CSV is missing required columns "id" and/or "approved"');
  }

  const nextCases = cases.map((c) => structuredClone(c));
  const indexById = new Map(nextCases.map((c, idx) => [c.id, idx]));

  const errors = [];
  let approvedCount = 0;
  let rejectedCount = 0;
  let skippedCount = 0;

  for (const row of rows) {
    const id = String(row.id ?? '').trim();
    if (!id) continue;

    const idx = indexById.get(id);
    if (idx === undefined) {
      errors.push(`Row "${id}": case ID not found in cases.json`);
      continue;
    }

    const tc = nextCases[idx];
    const approvedRaw = String(row.approved ?? '').trim().toLowerCase();
    const reviewerNotes = String(row.reviewer_notes ?? '').trim();

    if (approvedRaw === 'yes') {
      const correctedBoolRaw = String(row.corrected_is_correct ?? '').trim().toLowerCase();
      if (correctedBoolRaw !== '') {
        if (correctedBoolRaw === 'true') tc.expected_is_correct = true;
        else if (correctedBoolRaw === 'false') tc.expected_is_correct = false;
        else {
          errors.push(`Row "${id}": invalid corrected_is_correct "${row.corrected_is_correct}" (use true/false)`);
          continue;
        }
      }

      const correctedConceptRaw = String(row.corrected_concept ?? '').trim();
      if (correctedConceptRaw !== '') {
        const parsed = parseConceptRef(correctedConceptRaw, tc.subject, validConceptKeys);
        if (parsed.error) {
          errors.push(`Row "${id}": ${parsed.error}`);
          continue;
        }
        tc.expected_concept = parsed.concept;
      }

      tc.needs_review = false;
      tc.reviewed_by = trimmedReviewer;
      tc.reviewed_at = nowIso;
      if (reviewerNotes) {
        tc.reviewer_notes = reviewerNotes;
      } else {
        delete tc.reviewer_notes;
      }
      approvedCount += 1;
    } else if (approvedRaw === 'no') {
      tc.needs_review = true;
      tc.reviewed_by = null;
      tc.reviewed_at = null;
      tc.reviewer_notes = reviewerNotes || 'Rejected by reviewer (no note provided)';
      rejectedCount += 1;
    } else if (approvedRaw === '') {
      skippedCount += 1;
    } else {
      errors.push(`Row "${id}": invalid approved value "${row.approved}" (use yes, no, or leave blank)`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`Review CSV validation failed:\n- ${errors.join('\n- ')}`);
  }

  return {
    updatedCases: nextCases,
    counts: {
      approved: approvedCount,
      rejected: rejectedCount,
      skipped: skippedCount,
      total_rows: rows.length,
    },
  };
}
