// backend/ai/reportAnalysis.js
// Calls Gemini (via provider.generateJson) for narrative summaries, headline,
// teaching actions, anonymous student check-ins, and a warm-up question,
// validates output, and degrades deterministically on any AI or parse failure (never throws 500).

import { getProvider } from './providers/index.js';
import { buildReportPrompt } from './buildReportPrompt.js';
import {
  normaliseTopicKey,
  REPORT_MAX_CHECKIN_SELECTED,
} from '../services/insightsCalculations.js';

const MAX_NARRATIVE_LENGTH = 400;
const MAX_HEADLINE_LENGTH = 140;
const MAX_ACTION_TEXT_LENGTH = 300;
const MAX_WARMUP_LENGTH = 200;
const MAX_TEACHING_ACTIONS = 4;
const MIN_ESTIMATED_MINUTES = 5;
const MAX_ESTIMATED_MINUTES = 60;
const CONTROL_CHARS_RE = /[\x00-\x1F\x7F]/g;

function cleanText(raw, maxLen) {
  if (typeof raw !== 'string') return '';
  return raw.replace(CONTROL_CHARS_RE, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Strips optional markdown code fences and parses JSON.
 *
 * @param {string} rawText
 * @returns {Object}
 */
export function parseReportJson(rawText) {
  let cleaned = String(rawText ?? '').trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned
      .replace(/^```(json)?\n?/, '')
      .replace(/\n?```$/, '')
      .trim();
  }
  return JSON.parse(cleaned);
}

/**
 * Builds a deterministic, data-only summary sentence for a topic/concept gap when AI output
 * is unavailable or missing for that column.
 *
 * @param {Object} candidate
 * @returns {string}
 */
export function buildDeterministicSummary(candidate) {
  const pct = Math.round((candidate.evidence?.accuracy ?? 0) * 100);
  const count = candidate.students_attempted ?? 0;
  const studentWord = count === 1 ? 'student' : 'students';
  return `${pct}% of attempts on ${candidate.topic} were correct across ${count} ${studentWord}.`;
}

/**
 * Builds a deterministic headline from the top ranked candidate (<= 140 chars).
 */
export function buildDeterministicHeadline(candidates) {
  const top = Array.isArray(candidates) && candidates.length > 0 ? candidates[0] : null;
  if (!top) {
    return 'Class performance summary generated from recent quiz results.';
  }
  const pct = Math.round((top.evidence?.accuracy ?? 0) * 100);
  const count = top.students_attempted ?? 0;
  const studentWord = count === 1 ? 'student' : 'students';
  return `Top focus: ${top.topic} (${pct}% accuracy across ${count} ${studentWord}).`.slice(
    0,
    MAX_HEADLINE_LENGTH
  );
}

/**
 * Selects up to 5 anonymous student labels deterministically (lowest accuracy first,
 * already ordered in `anonymousStudents`).
 */
export function buildDeterministicCheckIns(anonymousStudents) {
  return (anonymousStudents || [])
    .slice(0, REPORT_MAX_CHECKIN_SELECTED)
    .map((s) => s.label)
    .filter(Boolean);
}


export function buildDeterministicImprovement(value = {}) {
  const closed = Number(value.closed) || 0, worsened = Number(value.worsened) || 0;
  const concept = cleanText(value.biggest_improvement, 150);
  return `${closed} gaps closed and ${worsened} worsened${concept ? `; biggest improvement: ${concept}` : ''}.`.slice(0, 200);
}

/**
 * Generates validated narrative report fields for pre-ranked topic/concept gaps and
 * anonymous student check-in candidates. Always resolves (never throws on AI/parse failures):
 *  - Only accepts AI gap entries matching a supplied candidate column.
 *  - Drops any check-in labels not in `anonymousStudents`.
 *  - Clamps `estimated_minutes` to int 5–60 and caps all string lengths.
 *  - Falls back deterministically on parse/AI failure with `ai_generated: false` and `status: 'fallback'`.
 *
 * @param {Object} input
 * @param {string} input.className
 * @param {string} input.subject
 * @param {Array<Object>} input.candidates
 * @param {Array<Object>} [input.anonymousStudents=[]]
 * @param {Function} [input.callModel] - Injectable for unit testing (defaults to getProvider().generateJson).
 * @returns {Promise<Object>}
 */
export async function generateReportNarrative({
  className,
  subject,
  candidates,
  anonymousStudents = [],
  classId = null,
  schoolId = null,
  improvement = {},
  callModel = (systemPrompt, userMessage) =>
    getProvider().generateJson(systemPrompt, userMessage, {
      priority: 'interactive',
      feature: 'report',
      classId,
      schoolId,
    }),
}) {
  const candidateByKey = new Map(
    (candidates || []).map((c) => [normaliseTopicKey(c.topic), c])
  );
  const suppliedLabels = new Set((anonymousStudents || []).map((s) => s.label));

  // Map<normalisedTopicLabel, { summary: string, suggested_action: string|null }>
  const aiByTopicKey = new Map();
  let aiFailed = false;
  let parsed = null;

  try {
    const { systemPrompt, userMessage } = buildReportPrompt({
      className,
      subject,
      candidates,
      anonymousStudents,
      improvement,
    });

    const rawText = await callModel(systemPrompt, userMessage);
    parsed = parseReportJson(rawText);

    if (!parsed || typeof parsed !== 'object') {
      aiFailed = true;
    } else if (Array.isArray(parsed.gaps)) {
      for (const item of parsed.gaps) {
        if (!item || typeof item.topic !== 'string') continue;

        const key = normaliseTopicKey(item.topic);
        if (!candidateByKey.has(key) || aiByTopicKey.has(key)) continue;

        const summary = cleanText(item.summary, MAX_NARRATIVE_LENGTH);
        const suggestedAction = cleanText(item.suggested_action, MAX_NARRATIVE_LENGTH);

        if (summary.length > 0) {
          aiByTopicKey.set(key, {
            summary,
            suggested_action: suggestedAction.length > 0 ? suggestedAction : null,
          });
        }
      }
    }
  } catch (err) {
    aiFailed = true;
    // Log generic error message only — never log prompt contents or PII
    console.error('[reportAnalysis] AI report generation failed, using deterministic fallback:', err.message);
  }

  let usedFallback = aiFailed;

  const gaps = (candidates || []).map((candidate) => {
    const key = normaliseTopicKey(candidate.topic);
    const aiEntry = aiByTopicKey.get(key);

    if (aiEntry && !aiFailed) {
      return {
        rank: candidate.rank,
        topic: candidate.topic,
        evidence: {
          accuracy: candidate.evidence.accuracy,
          attempts: candidate.evidence.attempts,
          students_affected: candidate.evidence.students_affected,
        },
        summary: aiEntry.summary,
        suggested_action: aiEntry.suggested_action,
      };
    }

    usedFallback = true;
    return {
      rank: candidate.rank,
      topic: candidate.topic,
      evidence: {
        accuracy: candidate.evidence.accuracy,
        attempts: candidate.evidence.attempts,
        students_affected: candidate.evidence.students_affected,
      },
      summary: buildDeterministicSummary(candidate),
      suggested_action: null,
    };
  });

  if (usedFallback) {
    return {
      ai_generated: false,
      status: 'fallback',
      headline: buildDeterministicHeadline(candidates),
      gaps,
      teaching_actions: [],
      students_to_check_in_with: buildDeterministicCheckIns(anonymousStudents),
      warmup_question: null,
      improvement: buildDeterministicImprovement(improvement),
    };
  }

  // Validate headline (<= 140 chars; fallback to deterministic headline if omitted)
  const rawHeadline = cleanText(parsed?.headline, MAX_HEADLINE_LENGTH);
  const headline = rawHeadline.length > 0 ? rawHeadline : buildDeterministicHeadline(candidates);

  // Validate teaching_actions (up to 4, estimated_minutes clamped to int 5–60)
  const teaching_actions = [];
  if (Array.isArray(parsed?.teaching_actions)) {
    for (const item of parsed.teaching_actions) {
      if (teaching_actions.length >= MAX_TEACHING_ACTIONS) break;
      if (!item || typeof item !== 'object') continue;
      const action = cleanText(item.action, MAX_ACTION_TEXT_LENGTH);
      const why = cleanText(item.why, MAX_ACTION_TEXT_LENGTH);
      if (!action || !why) continue;

      const rawMin = Number(item.estimated_minutes);
      const clampedMin = Number.isFinite(rawMin)
        ? Math.min(MAX_ESTIMATED_MINUTES, Math.max(MIN_ESTIMATED_MINUTES, Math.round(rawMin)))
        : 10;

      teaching_actions.push({
        action,
        why,
        estimated_minutes: clampedMin,
      });
    }
  }

  // Validate students_to_check_in_with: drop unsupplied labels, deduplicate, cap at 5
  const students_to_check_in_with = [];
  const seenLabels = new Set();
  if (Array.isArray(parsed?.students_to_check_in_with)) {
    for (const rawLabel of parsed.students_to_check_in_with) {
      if (students_to_check_in_with.length >= REPORT_MAX_CHECKIN_SELECTED) break;
      if (typeof rawLabel !== 'string') continue;
      const trimmed = rawLabel.trim();
      if (!suppliedLabels.has(trimmed) || seenLabels.has(trimmed)) continue;
      seenLabels.add(trimmed);
      students_to_check_in_with.push(trimmed);
    }
  }

  // Validate warmup_question (<= 200 chars or null)
  const rawWarmup = cleanText(parsed?.warmup_question, MAX_WARMUP_LENGTH);
  const warmup_question = rawWarmup.length > 0 ? rawWarmup : null;

  return {
    ai_generated: true,
    status: 'ready',
    headline,
    gaps,
    teaching_actions,
    students_to_check_in_with,
    warmup_question,
    improvement: cleanText(parsed?.improvement, 200) || buildDeterministicImprovement(improvement),
  };
}
