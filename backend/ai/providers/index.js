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
 *   Placeholder for Phase 2+ question generation. Currently throws `Error('not implemented')`.
 */

import { createGeminiProvider } from './gemini.js';

export const ALLOWED_PROVIDERS = Object.freeze(['gemini']);

let cachedProvider = null;

/**
 * Returns the cached AI provider selected by `process.env.AI_PROVIDER`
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
    cachedProvider = createGeminiProvider();
    return cachedProvider;
  }

  throw new Error(
    `Unknown AI_PROVIDER "${raw}". Allowed values: ${ALLOWED_PROVIDERS.join(', ')}`
  );
}

/**
 * Clears the cached provider instance. Intended for unit/integration tests.
 */
export function resetProviderForTests() {
  cachedProvider = null;
}
