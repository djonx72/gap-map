// backend/ai/providers/gemini.js
// Google Gemini AI provider with env-driven configuration, bounded exponential
// backoff with full jitter, Retry-After handling, and scrubbed error logging.

import { buildPrompt } from '../buildPrompt.js';
import { parseResponse } from '../parseResponse.js';
import { buildGenerationPrompt } from '../questionGeneration/buildGenerationPrompt.js';
import { reportActiveCallUsage } from '../guard/aiGuard.js';

const DEFAULT_MODEL = 'gemini-3.8-flash';
const DEFAULT_TIMEOUT_MS = 30000;
const DEFAULT_MAX_ATTEMPTS = 3;
const MIN_ATTEMPTS = 1;
const MAX_ATTEMPTS = 5;
const DEFAULT_THINKING_LEVEL = 'low';
const DEFAULT_BASE_DELAY_MS = 500;
const MAX_BACKOFF_DELAY_MS = 8000;
const MAX_RETRY_AFTER_MS = 10000;
const MAX_LOG_BODY_CHARS = 500;

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parsePositiveInt(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function parseMaxAttempts(value) {
  if (value === undefined || value === null || value === '') {
    return DEFAULT_MAX_ATTEMPTS;
  }
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed)) return DEFAULT_MAX_ATTEMPTS;
  return Math.min(MAX_ATTEMPTS, Math.max(MIN_ATTEMPTS, parsed));
}

function isRetryableStatus(status) {
  return status === 429 || (status >= 500 && status <= 599);
}

function parseRetryAfterSeconds(headers) {
  if (!headers || typeof headers.get !== 'function') return null;
  const raw = headers.get('retry-after') ?? headers.get('Retry-After');
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return null;
  }
  const trimmed = String(raw).trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds;
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, Math.ceil((dateMs - Date.now()) / 1000));
  }
  return null;
}

function parseRetryAfterMs(headers) {
  const seconds = parseRetryAfterSeconds(headers);
  if (seconds === null) return null;
  return Math.min(MAX_RETRY_AFTER_MS, Math.round(seconds * 1000));
}

function scrubAndTruncate(text, apiKey) {
  let cleaned = String(text ?? '');
  if (apiKey) {
    cleaned = cleaned.split(apiKey).join('[REDACTED]');
  }
  return cleaned.slice(0, MAX_LOG_BODY_CHARS);
}

function createProviderError(
  message,
  { status = null, retryable = false, attempts = 1, retryAfterSeconds = null }
) {
  const err = new Error(message);
  err.providerError = true;
  err.status = status;
  err.retryable = retryable;
  err.attempts = attempts;
  err.retryAfterSeconds = retryAfterSeconds;
  return err;
}

/**
 * Creates a Gemini AI provider instance with optional dependency injection for tests.
 *
 * @param {Object} [options]
 * @param {string} [options.apiKey]
 * @param {string} [options.model]
 * @param {typeof fetch} [options.fetchImpl]
 * @param {(ms: number) => Promise<void>} [options.sleep]
 * @param {number} [options.maxAttempts]
 * @param {number} [options.timeoutMs]
 * @param {number} [options.baseDelayMs]
 * @param {string} [options.thinkingLevel]
 * @param {() => number} [options.random]
 * @returns {import('./index.js').AiProvider}
 */
export function createGeminiProvider(options = {}) {
  const configuredModel =
    options.model !== undefined
      ? String(options.model).trim() || DEFAULT_MODEL
      : (process.env.GEMINI_MODEL || '').trim() || DEFAULT_MODEL;

  const configuredTimeoutMs = parsePositiveInt(
    options.timeoutMs !== undefined ? options.timeoutMs : process.env.GEMINI_TIMEOUT_MS,
    DEFAULT_TIMEOUT_MS
  );

  const configuredMaxAttempts = parseMaxAttempts(
    options.maxAttempts !== undefined
      ? options.maxAttempts
      : process.env.GEMINI_MAX_ATTEMPTS
  );

  const configuredBaseDelayMs =
    options.baseDelayMs !== undefined && Number.isFinite(Number(options.baseDelayMs))
      ? Math.max(0, Number(options.baseDelayMs))
      : DEFAULT_BASE_DELAY_MS;

  const rawThinkingLevel =
    options.thinkingLevel !== undefined
      ? options.thinkingLevel
      : process.env.GEMINI_THINKING_LEVEL !== undefined
        ? process.env.GEMINI_THINKING_LEVEL
        : DEFAULT_THINKING_LEVEL;
  const configuredThinkingLevel = String(rawThinkingLevel ?? '').trim();

  const sleepImpl = options.sleep ?? defaultSleep;
  const randomImpl = options.random ?? Math.random;
  const onUsageImpl = typeof options.onUsage === 'function' ? options.onUsage : null;

  const endpointUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    configuredModel
  )}:generateContent`;

  function computeBackoffMs(attempt) {
    const expDelay = Math.min(
      MAX_BACKOFF_DELAY_MS,
      configuredBaseDelayMs * Math.pow(2, attempt - 1)
    );
    return Math.floor(randomImpl() * expDelay);
  }

  async function generateJson(systemPrompt, userMessage) {
    const apiKey =
      options.apiKey !== undefined ? options.apiKey : process.env.GEMINI_API_KEY;

    if (!apiKey) {
      throw createProviderError('AI service configuration error (missing API key)', {
        status: null,
        retryable: false,
        attempts: 0,
      });
    }

    const fetchFn = options.fetchImpl ?? globalThis.fetch;

    const generationConfig = {
      temperature: 0.2,
      maxOutputTokens: 2000,
      responseMimeType: 'application/json',
    };

    if (configuredThinkingLevel !== '') {
      generationConfig.thinkingConfig = {
        thinkingLevel: configuredThinkingLevel,
      };
    }

    const requestBody = {
      system_instruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: userMessage }],
        },
      ],
      generationConfig,
    };

    let lastError;

    for (let attempt = 1; attempt <= configuredMaxAttempts; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), configuredTimeoutMs);

      try {
        const response = await fetchFn(endpointUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            // API key sent via header instead of URL query parameter to prevent
            // key leakage through server access logs and proxy logs.
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(requestBody),
          signal: controller.signal,
        });

        if (!response.ok) {
          let rawBody = '';
          try {
            rawBody = await response.text();
          } catch {
            rawBody = '';
          }

          const status = response.status;
          const retryable = isRetryableStatus(status);
          const retryAfterSeconds = parseRetryAfterSeconds(response.headers);

          console.error(
            `[AI Provider: gemini] Attempt ${attempt}/${configuredMaxAttempts} failed with status ${status}:`,
            scrubAndTruncate(rawBody, apiKey)
          );

          const err = createProviderError(`AI service error (status ${status})`, {
            status,
            retryable,
            attempts: attempt,
            retryAfterSeconds,
          });

          if (!retryable || attempt >= configuredMaxAttempts) {
            throw err;
          }

          lastError = err;
          const retryAfterMs =
            status === 429 ? parseRetryAfterMs(response.headers) : null;
          const delayMs =
            retryAfterMs !== null ? retryAfterMs : computeBackoffMs(attempt);
          await sleepImpl(delayMs);
          continue;
        }

        let data;
        try {
          data = await response.json();
        } catch (parseErr) {
          console.error(
            `[AI Provider: gemini] Attempt ${attempt}/${configuredMaxAttempts} failed to parse response JSON:`,
            scrubAndTruncate(parseErr?.message, apiKey)
          );
          throw createProviderError('AI service error (invalid JSON response)', {
            status: response.status,
            retryable: false,
            attempts: attempt,
          });
        }

        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) {
          console.error(
            `[AI Provider: gemini] Attempt ${attempt}/${configuredMaxAttempts} returned an empty response`
          );
          throw createProviderError('AI service error (empty response)', {
            status: response.status,
            retryable: false,
            attempts: attempt,
          });
        }

        const usageMeta = data?.usageMetadata ?? null;
        const usageReport = {
          model: configuredModel,
          http_status: response.status,
          attempts: attempt,
          prompt_tokens:
            typeof usageMeta?.promptTokenCount === 'number' ? usageMeta.promptTokenCount : null,
          completion_tokens:
            typeof usageMeta?.candidatesTokenCount === 'number'
              ? usageMeta.candidatesTokenCount
              : null,
          thinking_tokens:
            typeof usageMeta?.thoughtsTokenCount === 'number' ? usageMeta.thoughtsTokenCount : null,
        };
        if (onUsageImpl) {
          onUsageImpl(usageReport);
        }
        reportActiveCallUsage(usageReport);

        return rawText;
      } catch (err) {
        // Already classified provider errors (non-retryable HTTP, parse, empty, or exhausted)
        if (typeof err?.retryable === 'boolean' && typeof err?.attempts === 'number') {
          throw err;
        }

        const isAbort = err?.name === 'AbortError' || controller.signal.aborted;
        const message = isAbort
          ? 'AI service error (timeout)'
          : 'AI service error (network)';

        console.error(
          `[AI Provider: gemini] Attempt ${attempt}/${configuredMaxAttempts} failed (${isAbort ? 'timeout' : 'network'}):`,
          scrubAndTruncate(err?.message, apiKey)
        );

        lastError = createProviderError(message, {
          status: null,
          retryable: true,
          attempts: attempt,
        });

        if (attempt >= configuredMaxAttempts) {
          throw lastError;
        }

        await sleepImpl(computeBackoffMs(attempt));
      } finally {
        clearTimeout(timeoutId);
      }
    }

    throw lastError;
  }

  async function analyse(input) {
    const { systemPrompt, userMessage } = buildPrompt(input);
    const rawText = await generateJson(systemPrompt, userMessage);
    return parseResponse(rawText);
  }

  async function generateQuestions(input) {
    const { systemPrompt, userMessage } = buildGenerationPrompt(input);
    const rawText = await generateJson(systemPrompt, userMessage);
    const cleaned = String(rawText ?? '')
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      throw createProviderError('AI service error (expected JSON array of questions)', {
        status: null,
        retryable: false,
        attempts: 1,
      });
    }
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.questions)) return parsed.questions;
    if (parsed && Array.isArray(parsed.drafts)) return parsed.drafts;
    throw createProviderError('AI service error (expected JSON array of questions)', {
      status: null,
      retryable: false,
      attempts: 1,
    });
  }

  return {
    name: 'gemini',
    analyse,
    generateJson,
    generateQuestions,
  };
}
