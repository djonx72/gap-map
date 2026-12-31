import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  getProvider,
  resetProviderForTests,
  ALLOWED_PROVIDERS,
} from '../ai/providers/index.js';
import { createGeminiProvider } from '../ai/providers/gemini.js';
import { createGuardedProvider } from '../ai/guard/aiGuard.js';
import { analyseAnswer } from '../ai/analyseAnswer.js';
import { FALLBACK_ROOT_GAP_PREFIX } from '../services/insightsCalculations.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '..');

function makeOkResponse(text) {
  return {
    ok: true,
    status: 200,
    headers: new Headers(),
    json: async () => ({
      candidates: [{ content: { parts: [{ text }] } }],
    }),
  };
}

function makeErrorResponse(status, body = 'error body', headersInit = {}) {
  return {
    ok: false,
    status,
    headers: new Headers(headersInit),
    text: async () => body,
  };
}

const sampleSubmission = {
  submission_id: 'sub-provider-1',
  subject: 'Mathematics',
  topic: 'Linear Equations',
  difficulty: 'medium',
  question: 'Solve for x: 2x + 3 = 11',
  correct_answer: 'x = 4',
  student_answer: 'x = 7',
  question_type: 'short',
};

const validModelJson = JSON.stringify({
  is_correct: false,
  root_gap: 'Inverse operations',
  explanation: 'Subtract 3 from both sides before dividing by 2.',
  next_step: 'Practice two-step linear equations.',
  teacher_report: 'Student added 3 instead of subtracting 3.',
  confidence_score: 0.91,
});

describe('AI provider factory (providers/index.js)', () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    resetProviderForTests();
  });

  afterEach(() => {
    resetProviderForTests();
    for (const key of [
      'AI_PROVIDER',
      'GEMINI_MODEL',
      'GEMINI_TIMEOUT_MS',
      'GEMINI_MAX_ATTEMPTS',
      'GEMINI_THINKING_LEVEL',
      'GEMINI_API_KEY',
    ]) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
    vi.restoreAllMocks();
  });

  it('defaults to gemini, caches the instance, and resets via resetProviderForTests', () => {
    delete process.env.AI_PROVIDER;

    const first = getProvider();
    const second = getProvider();

    expect(first.name).toBe('gemini');
    expect(second).toBe(first);

    resetProviderForTests();
    const third = getProvider();
    expect(third.name).toBe('gemini');
    expect(third).not.toBe(first);
  });

  it('throws a clear error naming allowed values when AI_PROVIDER is unknown', () => {
    process.env.AI_PROVIDER = 'unknown';

    expect(() => getProvider()).toThrow(/Unknown AI_PROVIDER "unknown"/);
    for (const allowed of ALLOWED_PROVIDERS) {
      expect(() => getProvider()).toThrow(new RegExp(allowed));
    }
  });
});

describe('Gemini AI provider (providers/gemini.js)', () => {
  const savedEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetProviderForTests();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    resetProviderForTests();
    globalThis.fetch = originalFetch;
    for (const key of [
      'AI_PROVIDER',
      'GEMINI_MODEL',
      'GEMINI_TIMEOUT_MS',
      'GEMINI_MAX_ATTEMPTS',
      'GEMINI_THINKING_LEVEL',
      'GEMINI_API_KEY',
    ]) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
    vi.restoreAllMocks();
  });

  it('succeeds on generateJson and analyse, sending x-goog-api-key header and default generationConfig', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(makeOkResponse('{"ok":true}'))
      .mockResolvedValueOnce(makeOkResponse(validModelJson));
    const sleep = vi.fn(async () => {});

    const provider = createGeminiProvider({
      apiKey: 'secret-test-key-123',
      fetchImpl,
      sleep,
    });

    const raw = await provider.generateJson('sys prompt', 'user msg');
    expect(raw).toBe('{"ok":true}');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent'
    );
    expect(url).not.toContain('secret-test-key-123');
    expect(init.headers['x-goog-api-key']).toBe('secret-test-key-123');

    const body = JSON.parse(init.body);
    expect(body.generationConfig).toEqual({
      temperature: 0.2,
      maxOutputTokens: 2000,
      responseMimeType: 'application/json',
      thinkingConfig: { thinkingLevel: 'low' },
    });

    const analysed = await provider.analyse(sampleSubmission);
    expect(analysed).toEqual({
      is_correct: false,
      root_gap: 'Inverse operations',
      explanation: 'Subtract 3 from both sides before dividing by 2.',
      next_step: 'Practice two-step linear equations.',
      teacher_report: 'Student added 3 instead of subtracting 3.',
      confidence_score: 0.91,
      concept_code: null,
      suggested_concept: null,
    });
  });

  it('generateQuestions builds a prompt, calls mocked Gemini fetch, and parses a JSON array', async () => {
    const generated = [{
      type: 'short',
      difficulty: 'medium',
      content: 'What is 1 + 1?',
      options: null,
      correct_answer: '2',
      explanation: 'Add the two numbers.',
      distractor_notes: null,
    }];
    const fetchImpl = vi.fn().mockResolvedValueOnce(makeOkResponse(JSON.stringify(generated)));
    const provider = createGeminiProvider({
      apiKey: 'test-key',
      fetchImpl,
      sleep: vi.fn(),
    });

    const result = await provider.generateQuestions({
      subject: 'Mathematics',
      concept: { name: 'Number' },
      count: 1,
      types: ['short'],
    });

    expect(result).toEqual(generated);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const requestBody = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(requestBody.system_instruction.parts[0].text).toContain('JSON array');
    expect(requestBody.contents[0].parts[0].text).toContain('<subject>Mathematics</subject>');
    expect(requestBody.contents[0].parts[0].text).toContain('<count>1</count>');
  });

  it('generateQuestions accepts a questions envelope and rejects invalid JSON without another fetch', async () => {
    const generated = [{ type: 'mcq', content: 'Pick one.' }];
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(makeOkResponse(JSON.stringify({ questions: generated })))
      .mockResolvedValueOnce(makeOkResponse('not-json'));
    const provider = createGeminiProvider({ apiKey: 'test-key', fetchImpl, sleep: vi.fn() });

    await expect(provider.generateQuestions({ count: 1 })).resolves.toEqual(generated);
    await expect(provider.generateQuestions({ count: 1 })).rejects.toThrow(/expected JSON array of questions/);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('omits thinkingConfig entirely when GEMINI_THINKING_LEVEL is empty string', async () => {
    process.env.GEMINI_THINKING_LEVEL = '';
    const fetchImpl = vi.fn().mockResolvedValueOnce(makeOkResponse('{"ok":true}'));
    const provider = createGeminiProvider({
      apiKey: 'test-key',
      fetchImpl,
      sleep: vi.fn(),
    });

    await provider.generateJson('sys', 'user');

    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.generationConfig).not.toHaveProperty('thinkingConfig');
    expect(body.generationConfig).toEqual({
      temperature: 0.2,
      maxOutputTokens: 2000,
      responseMimeType: 'application/json',
    });
  });

  it('retries on 503 and succeeds on a subsequent attempt', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(makeErrorResponse(503, 'service unavailable'))
      .mockResolvedValueOnce(makeErrorResponse(503, 'still unavailable'))
      .mockResolvedValueOnce(makeOkResponse('{"recovered":true}'));
    const sleep = vi.fn(async () => {});

    const provider = createGeminiProvider({
      apiKey: 'test-key',
      fetchImpl,
      sleep,
      maxAttempts: 3,
      baseDelayMs: 500,
      random: () => 0.5,
    });

    const res = await provider.generateJson('sys', 'user');
    expect(res).toBe('{"recovered":true}');
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenNthCalledWith(1, 250);
    expect(sleep).toHaveBeenNthCalledWith(2, 500);
  });

  it('all attempts fail -> analyseAnswer returns the fallback with ai_failed: true and matching FALLBACK_ROOT_GAP_PREFIX', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MAX_ATTEMPTS = '1';
    globalThis.fetch = vi.fn().mockResolvedValue(makeErrorResponse(503, 'down'));

    const result = await analyseAnswer(sampleSubmission);

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      submission_id: 'sub-provider-1',
      is_correct: false,
      root_gap: 'Unable to diagnose — AI engine error',
      explanation:
        'We could not analyse your answer right now. Your teacher has been notified.',
      next_step: null,
      teacher_report:
        'AI engine failed to analyse this submission. Please try again or contact support.',
      confidence_score: 0.00,
      concept_id: null,
      concept_flagged: false,
      suggested_concept: null,
      ai_failed: true,
    });
    expect(result.root_gap.startsWith(FALLBACK_ROOT_GAP_PREFIX)).toBe(true);
  });

  it.each([400, 401, 403, 404])(
    'does NOT retry on HTTP %d (exactly one attempt)',
    async (status) => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValue(makeErrorResponse(status, `client error ${status}`));
      const sleep = vi.fn(async () => {});

      const provider = createGeminiProvider({
        apiKey: 'test-key',
        fetchImpl,
        sleep,
        maxAttempts: 3,
      });

      let caught;
      try {
        await provider.generateJson('sys', 'user');
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(Error);
      expect(caught.message).toBe(`AI service error (status ${status})`);
      expect(caught.status).toBe(status);
      expect(caught.retryable).toBe(false);
      expect(caught.attempts).toBe(1);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      expect(sleep).not.toHaveBeenCalled();
    }
  );

  it('retries on timeout (AbortError) up to maxAttempts', async () => {
    const abortErr = Object.assign(new Error('The operation was aborted'), {
      name: 'AbortError',
    });
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(abortErr)
      .mockResolvedValueOnce(makeOkResponse('{"afterTimeout":true}'));
    const sleep = vi.fn(async () => {});

    const provider = createGeminiProvider({
      apiKey: 'test-key',
      fetchImpl,
      sleep,
      maxAttempts: 3,
      baseDelayMs: 500,
      random: () => 0.5,
    });

    const result = await provider.generateJson('sys', 'user');
    expect(result).toBe('{"afterTimeout":true}');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);

    // Exhausted timeouts throw retryable error with attempts = maxAttempts
    const alwaysTimeoutFetch = vi.fn().mockRejectedValue(abortErr);
    const exhaustedProvider = createGeminiProvider({
      apiKey: 'test-key',
      fetchImpl: alwaysTimeoutFetch,
      sleep: vi.fn(async () => {}),
      maxAttempts: 3,
    });

    await expect(exhaustedProvider.generateJson('sys', 'user')).rejects.toMatchObject({
      message: 'AI service error (timeout)',
      status: null,
      retryable: true,
      attempts: 3,
    });
    expect(alwaysTimeoutFetch).toHaveBeenCalledTimes(3);
  });

  it('honours Retry-After header (seconds) on 429 and caps it at 10s', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(makeErrorResponse(429, 'rate limited', { 'Retry-After': '3' }))
      .mockResolvedValueOnce(makeErrorResponse(429, 'rate limited', { 'Retry-After': '60' }))
      .mockResolvedValueOnce(makeOkResponse('{"ok":true}'));
    const sleep = vi.fn(async () => {});

    const provider = createGeminiProvider({
      apiKey: 'test-key',
      fetchImpl,
      sleep,
      maxAttempts: 3,
    });

    const result = await provider.generateJson('sys', 'user');
    expect(result).toBe('{"ok":true}');
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenNthCalledWith(1, 3000);
    expect(sleep).toHaveBeenNthCalledWith(2, 10000);
  });

  it('never retries JSON-parse failures', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(makeOkResponse('not valid json'));
    const sleep = vi.fn(async () => {});

    const provider = createGeminiProvider({
      apiKey: 'test-key',
      fetchImpl,
      sleep,
      maxAttempts: 3,
    });

    await expect(provider.analyse(sampleSubmission)).rejects.toThrow(
      /not valid JSON/
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('clamps GEMINI_MAX_ATTEMPTS to [1, 5]', async () => {
    process.env.GEMINI_MAX_ATTEMPTS = '99';
    const fetchImplHigh = vi.fn().mockResolvedValue(makeErrorResponse(503, 'down'));
    const providerHigh = createGeminiProvider({
      apiKey: 'test-key',
      fetchImpl: fetchImplHigh,
      sleep: vi.fn(async () => {}),
    });

    await expect(providerHigh.generateJson('sys', 'user')).rejects.toMatchObject({
      attempts: 5,
    });
    expect(fetchImplHigh).toHaveBeenCalledTimes(5);

    process.env.GEMINI_MAX_ATTEMPTS = '0';
    const fetchImplLow = vi.fn().mockResolvedValue(makeErrorResponse(503, 'down'));
    const providerLow = createGeminiProvider({
      apiKey: 'test-key',
      fetchImpl: fetchImplLow,
      sleep: vi.fn(async () => {}),
    });

    await expect(providerLow.generateJson('sys', 'user')).rejects.toMatchObject({
      attempts: 1,
    });
    expect(fetchImplLow).toHaveBeenCalledTimes(1);
  });

  it('never leaks API key or raw response body in thrown errors, and scrubs/truncates server logs', async () => {
    const secretKey = 'AIzaSy-SUPER-SECRET-KEY-987654321';
    const rawBody = `SENSITIVE_RAW_BODY_MARKER key=${secretKey} ` + 'X'.repeat(900);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const fetchImpl = vi.fn().mockResolvedValue(makeErrorResponse(403, rawBody));
    const provider = createGeminiProvider({
      apiKey: secretKey,
      fetchImpl,
      sleep: vi.fn(async () => {}),
    });

    let caught;
    try {
      await provider.generateJson('sys', 'user');
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(Error);
    const serializedError = JSON.stringify({
      message: caught.message,
      status: caught.status,
      retryable: caught.retryable,
      attempts: caught.attempts,
      ...caught,
    });
    expect(serializedError).not.toContain(secretKey);
    expect(serializedError).not.toContain('SENSITIVE_RAW_BODY_MARKER');

    // Verify server-side log was scrubbed of the API key and truncated to 500 chars
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const loggedArgs = errorSpy.mock.calls[0];
    const loggedText = loggedArgs.map(String).join(' ');
    expect(loggedText).not.toContain(secretKey);
    expect(loggedText).toContain('[REDACTED]');
    expect(String(loggedArgs[1]).length).toBeLessThanOrEqual(500);
  });

  it('exposes usageMetadata (prompt/completion/thinking tokens) to the AI guard without changing return shape', async () => {
    const loggedRows = [];
    const fetchImpl = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
        usageMetadata: {
          promptTokenCount: 210,
          candidatesTokenCount: 45,
          thoughtsTokenCount: 18,
        },
      }),
    });

    const guarded = createGuardedProvider(
      createGeminiProvider({
        apiKey: 'test-key',
        model: 'gemini-3.8-flash',
        fetchImpl,
        sleep: async () => {},
      }),
      {
        usageLogEnabled: true,
        insertUsageRows: async (rows) => {
          loggedRows.push(...rows);
        },
        logger: { warn: vi.fn(), error: vi.fn() },
      }
    );

    const out = await guarded.generateJson('sys', 'user', {
      priority: 'interactive',
      feature: 'report',
      classId: '11111111-1111-4111-8111-111111111111',
    });

    expect(out).toBe('{"ok":true}');
    await guarded.flushUsageLog();
    expect(loggedRows).toHaveLength(1);
    expect(loggedRows[0]).toMatchObject({
      feature: 'report',
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      priority: 'interactive',
      outcome: 'ok',
      http_status: 200,
      attempts: 1,
      prompt_tokens: 210,
      completion_tokens: 45,
      thinking_tokens: 18,
      class_id: '11111111-1111-4111-8111-111111111111',
    });
  });
});

describe('AI provider architectural boundary', () => {
  it('no module outside backend/ai/providers imports the Gemini HTTP client directly', () => {
    const violations = [];

    function walk(dir) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          // Skip backend/ai/providers itself
          if (fullPath === path.join(BACKEND_ROOT, 'ai', 'providers')) continue;
          walk(fullPath);
        } else if (entry.isFile() && entry.name.endsWith('.js')) {
          // Skip this test file itself (which tests createGeminiProvider directly)
          if (fullPath === __filename) continue;
          const content = fs.readFileSync(fullPath, 'utf8');
          if (
            /['"][^'"]*geminiClient(?:\.js)?['"]/.test(content) ||
            /['"][^'"]*providers\/gemini(?:\.js)?['"]/.test(content) ||
            /generativelanguage\.googleapis\.com\/v\d/.test(content)
          ) {
            violations.push(path.relative(BACKEND_ROOT, fullPath));
          }
        }
      }
    }

    walk(BACKEND_ROOT);
    expect(violations).toEqual([]);
  });
});
