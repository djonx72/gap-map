// backend/ai/providers/index.js
// Factory and cache for the configured AI provider.

/**
 * AI Provider Interface
 *
 * Every provider returned by `getProvider()` implements the following contract:
 *
 * @typedef {Object} DiagnosticResult
 * @property {boolean} is_correct
 * @property {string|null} root_gap
 * @property {string} explanation
 * @property {string|null} next_step
 * @property {string} teacher_report
 * @property {number} confidence_score
 *
 * @typedef {Object} AiProvider
 * @property {string} name
 *   Canonical provider name (e.g. 'gemini').
 * @property {(input: Object) => Promise<DiagnosticResult>} analyse
 *   Builds the diagnostic prompt via `buildPrompt(input)`, calls the underlying
 *   model with retries, parses the output via `parseResponse`, and returns the
 *   validated diagnostic result.
 * @property {(systemPrompt: string, userMessage: string) => Promise<string>} generateJson
 *   Sends a system prompt and user message to the underlying model with retries
 *   and returns the raw JSON text string.
 * @property {(input?: Object) => Promise<Array<Object>>} generateQuestions
 *   Builds the question generation prompt, calls the underlying model with retries,
 *   and returns the parsed array of draft questions.
 */

import { createGeminiProvider } from './gemini.js';
import { createClaudeProvider } from './claude.js';
import { createGuardedProvider } from '../guard/aiGuard.js';
export { AiBusyError, AiUnavailableError } from '../guard/aiErrors.js';

export const ALLOWED_PROVIDERS = Object.freeze(['gemini', 'claude']);

let cachedProvider = null;

/**
 * Returns the cached guarded AI provider selected by `process.env.AI_PROVIDER`
 * (defaults to `'gemini'`). Throws if `AI_PROVIDER` is set to an unknown value.
 *
 * @returns {AiProvider}
 */
export function getProvider() {
  if (cachedProvider) {
    return cachedProvider;
  }

  const raw = process.env.AI_PROVIDER;
  const providerName =
    raw === undefined || String(raw).trim() === ''
      ? 'gemini'
      : String(raw).trim().toLowerCase();

  if (providerName === 'gemini') {
    cachedProvider = createGuardedProvider(createGeminiProvider(), {
      defaultModel: (process.env.GEMINI_MODEL || '').trim() || 'gemini-3.8-flash',
    });
    return cachedProvider;
  }

  if (providerName === 'claude') {
    cachedProvider = createGuardedProvider(createClaudeProvider(), {
      defaultModel: (process.env.ANTHROPIC_MODEL || '').trim() || 'claude-haiku-4-5',
    });
    return cachedProvider;
  }

  throw new Error(
    `Unknown AI_PROVIDER "${raw}". Allowed values: ${ALLOWED_PROVIDERS.join(', ')}`
  );
}

/**
 * Returns the current in-process AI guard health snapshot without
 * instantiating a new provider if none has been created yet.
 */
export function getAiHealth() {
  if (!cachedProvider || typeof cachedProvider.getHealth !== 'function') {
    return {
      state: 'ok',
      since: null,
      retryAt: null,
      consecutiveFailures: 0,
    };
  }
  return cachedProvider.getHealth();
}

/**
 * Flushes any buffered AI usage log rows (best-effort, never throws).
 */
export async function flushAiUsageLog() {
  if (!cachedProvider || typeof cachedProvider.flushUsageLog !== 'function') {
    return { flushed: 0, dropped: 0 };
  }
  return cachedProvider.flushUsageLog();
}

/**
 * Clears the cached provider instance. Intended for unit/integration tests.
 */
export function resetProviderForTests() {
  if (cachedProvider && typeof cachedProvider.flushUsageLog === 'function') {
    // Discard/flush timer cleanup not needed if usage logger is unref'd
  }
  cachedProvider = null;
}
