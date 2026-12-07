// backend/ai/reportAnalysis.js
// Calls Gemini for narrative summaries of pre-ranked topic gaps, validates output,
// and degrades deterministically on any AI or parse failure (never throws 500).

import { getProvider } from './providers/index.js';
import { buildReportPrompt } from './buildReportPrompt.js';
import { normaliseTopicKey } from '../services/insightsCalculations.js';

const MAX_NARRATIVE_LENGTH = 400;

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
 * Builds a deterministic, data-only summary sentence for a topic gap when AI output
 * is unavailable or missing for that topic.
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
 * Generates validated narrative summaries & suggested actions for pre-ranked topic gaps.
 * Always resolves (never throws on AI/parse failures):
 *  - Only accepts AI entries matching a supplied candidate topic.
 *  - Caps summary and suggested_action at 400 characters.
 *  - Falls back deterministically for any missing/invalid topic or AI failure, setting
 *    `ai_generated: false` whenever any fallback text is used.
 *
 * @param {Object} input
 * @param {string} input.className
 * @param {string} input.subject
 * @param {Array<Object>} input.candidates
 * @param {Function} [input.callModel] - Injectable for unit testing (defaults to getProvider().generateJson).
 * @returns {Promise<{ ai_generated: boolean, gaps: Array<Object> }>}
 */
export async function generateReportNarrative({
  className,
  subject,
  candidates,
  callModel = (systemPrompt, userMessage) =>
    getProvider().generateJson(systemPrompt, userMessage),
}) {
  const candidateByKey = new Map(
    candidates.map((c) => [c.topic_key ?? normaliseTopicKey(c.topic), c])
  );

  // Map<topicKey, { summary: string, suggested_action: string|null }>
  const aiByTopicKey = new Map();

  try {
    const { systemPrompt, userMessage } = buildReportPrompt({
      className,
      subject,
      candidates,
    });

    const rawText = await callModel(systemPrompt, userMessage);
    const parsed = parseReportJson(rawText);

    if (parsed && Array.isArray(parsed.gaps)) {
      for (const item of parsed.gaps) {
        if (!item || typeof item.topic !== 'string') continue;

        const key = normaliseTopicKey(item.topic);
        if (!candidateByKey.has(key) || aiByTopicKey.has(key)) continue;

        const summary =
          typeof item.summary === 'string'
            ? item.summary.trim().slice(0, MAX_NARRATIVE_LENGTH)
            : '';
        const suggestedAction =
          typeof item.suggested_action === 'string'
            ? item.suggested_action.trim().slice(0, MAX_NARRATIVE_LENGTH)
            : '';

        if (summary.length > 0) {
          aiByTopicKey.set(key, {
            summary,
            suggested_action: suggestedAction.length > 0 ? suggestedAction : null,
          });
        }
      }
    }
  } catch (err) {
    // Log generic error message only — never log prompt contents or PII
    console.error('[reportAnalysis] AI report generation failed, using deterministic fallback:', err.message);
  }

  let usedFallback = false;

  const gaps = candidates.map((candidate) => {
    const key = candidate.topic_key ?? normaliseTopicKey(candidate.topic);
    const aiEntry = aiByTopicKey.get(key);

    if (aiEntry) {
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

  return {
    ai_generated: !usedFallback,
    gaps,
  };
}
