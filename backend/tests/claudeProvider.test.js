import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { getProvider, resetProviderForTests, ALLOWED_PROVIDERS } from '../ai/providers/index.js';
import { createClaudeProvider } from '../ai/providers/claude.js';
import { createGuardedProvider } from '../ai/guard/aiGuard.js';

function makeClaudeOkResponse(text, model = 'claude-haiku-4-5') {
  return {
    ok: true,
    status: 200,
    headers: new Headers(),
    json: async () => ({
      model,
      content: [{ type: 'text', text }],
      usage: { input_tokens: 180, output_tokens: 55 },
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
  submission_id: 'sub-claude-1',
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
  confidence_score: 0.9,
});

describe('Claude AI provider (providers/claude.js)', () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    resetProviderForTests();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    resetProviderForTests();
    for (const key of [
      'AI_PROVIDER',
      'ANTHROPIC_API_KEY',
      'ANTHROPIC_MODEL',
      'ANTHROPIC_TIMEOUT_MS',
      'ANTHROPIC_MAX_ATTEMPTS',
    ]) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
    vi.restoreAllMocks();
  });

  it('registers claude in ALLOWED_PROVIDERS and selects it via AI_PROVIDER=claude', () => {
    expect(ALLOWED_PROVIDERS).toContain('claude');
    process.env.AI_PROVIDER = 'claude';
    const provider = getProvider();
    expect(provider.name).toBe('claude');
  });

  it('succeeds on generateJson, analyse, and generateQuestions with x-api-key header', async () => {
    const generated = [
      {
        type: 'short',
        difficulty: 'easy',
        content: 'What is 2 + 2?',
        options: null,
        correct_answer: '4',
        explanation: 'Add 2 and 2.',
        distractor_notes: null,
      },
    ];
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(makeClaudeOkResponse('{"ok":true}'))
      .mockResolvedValueOnce(makeClaudeOkResponse(validModelJson))
      .mockResolvedValueOnce(makeClaudeOkResponse(JSON.stringify(generated)));

    const provider = createClaudeProvider({
      apiKey: 'sk-ant-secret-key',
      fetchImpl,
      sleep: vi.fn(),
    });

    await expect(provider.generateJson('sys prompt', 'user msg')).resolves.toBe('{"ok":true}');

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init.headers['x-api-key']).toBe('sk-ant-secret-key');
    expect(init.headers['anthropic-version']).toBe('2023-06-01');
    const body = JSON.parse(init.body);
    expect(body.system).toBe('sys prompt');
    expect(body.messages).toEqual([{ role: 'user', content: 'user msg' }]);

    const analysed = await provider.analyse(sampleSubmission);
    expect(analysed.root_gap).toBe('Inverse operations');
    expect(analysed.is_correct).toBe(false);

    await expect(
      provider.generateQuestions({ subject: 'Mathematics', concept: { name: 'Addition' }, count: 1, types: ['short'] })
    ).resolves.toEqual(generated);
  });

  it('does not retry on HTTP 401 and scrubs API key from logs', async () => {
    const secret = 'sk-ant-super-secret-123';
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchImpl = vi.fn().mockResolvedValue(makeErrorResponse(401, `bad key ${secret}`));
    const sleep = vi.fn();

    const provider = createClaudeProvider({
      apiKey: secret,
      fetchImpl,
      sleep,
      maxAttempts: 3,
    });

    await expect(provider.generateJson('sys', 'user')).rejects.toMatchObject({
      status: 401,
      retryable: false,
      attempts: 1,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();

    const logged = errorSpy.mock.calls[0].map(String).join(' ');
    expect(logged).not.toContain(secret);
    expect(logged).toContain('[REDACTED]');
  });

  it('reports token usage to the AI guard without changing return shape', async () => {
    const loggedRows = [];
    const fetchImpl = vi.fn().mockResolvedValueOnce(makeClaudeOkResponse('{"ok":true}', 'claude-haiku-4-5'));
    const guarded = createGuardedProvider(
      createClaudeProvider({ apiKey: 'sk-ant-test', fetchImpl, sleep: async () => {} }),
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
    });

    expect(out).toBe('{"ok":true}');
    await guarded.flushUsageLog();
    expect(loggedRows).toHaveLength(1);
    expect(loggedRows[0]).toMatchObject({
      provider: 'claude',
      model: 'claude-haiku-4-5',
      outcome: 'ok',
      prompt_tokens: 180,
      completion_tokens: 55,
      thinking_tokens: null,
    });
  });
});
