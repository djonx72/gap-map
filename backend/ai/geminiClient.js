// backend/ai/geminiClient.js
// Makes the API call to Google Gemini Flash with bounded retry on transient errors.

const GEMINI_URL =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent';

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_BASE_DELAY_MS = 500;
const REQUEST_TIMEOUT_MS = 30000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGemini(
  systemPrompt,
  userMessage,
  {
    maxRetries = DEFAULT_MAX_RETRIES,
    baseDelayMs = DEFAULT_BASE_DELAY_MS,
    timeoutMs = REQUEST_TIMEOUT_MS,
  } = {}
) {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not set in environment variables');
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
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 2000,
      responseMimeType: 'application/json',
      thinkingConfig: {
        thinkingLevel: 'minimal',
      },
    },
  };

  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(GEMINI_URL, {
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
        const errorBody = await response.text();
        console.error(`[Gemini API] Request failed with status ${response.status}:`, errorBody);
        const err = new Error(`Gemini API error: ${response.status}`);
        err.status = response.status;

        if (RETRYABLE_STATUSES.has(response.status) && attempt < maxRetries) {
          lastError = err;
          await sleep(baseDelayMs * Math.pow(2, attempt));
          continue;
        }
        throw err;
      }

      const data = await response.json();
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;

      if (!rawText) {
        throw new Error('Gemini returned an empty response');
      }

      return rawText;
    } catch (err) {
      if (err.name === 'AbortError') {
        lastError = new Error('Gemini API request timed out after 30 seconds');
      } else {
        lastError = err;
      }

      // Do not retry non-retryable HTTP errors (400, 401, 403, 404, etc.)
      const isNonRetryableHttp =
        typeof err.status === 'number' && !RETRYABLE_STATUSES.has(err.status);

      if (isNonRetryableHttp || attempt >= maxRetries) {
        throw lastError;
      }

      await sleep(baseDelayMs * Math.pow(2, attempt));
    } finally {
      clearTimeout(timeout);
    }
  }

  throw lastError;
}

export { callGemini };
