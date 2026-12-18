import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createTokenBucket, resolveTokenBucketConfig } from '../ai/guard/tokenBucket.js';
import { createCircuitBreaker } from '../ai/guard/circuitBreaker.js';
import { createUsageLogger, ALLOWED_USAGE_COLUMNS } from '../ai/guard/usageLog.js';
import { createGuardedProvider } from '../ai/guard/aiGuard.js';
import { AiBusyError, AiUnavailableError } from '../ai/guard/aiErrors.js';
import { generateReportNarrative } from '../ai/reportAnalysis.js';

function makeClock(start = 1_000_000) {
  let now = start;
  const sleeps = [];
  return {
    now: () => now,
    advance: (ms) => {
      now += ms;
    },
    sleeps,
    sleep: async (ms) => {
      sleeps.push(ms);
      now += ms;
    },
  };
}

describe('AI guard tokenBucket', () => {
  const savedEnv = { ...process.env };

  afterEach(() => {
    for (const key of ['AI_REQUESTS_PER_MINUTE', 'GEMINI_MAX_RPM', 'AI_INTERACTIVE_RESERVE', 'AI_INTERACTIVE_MAX_WAIT_MS']) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
  });

  it('refills tokens proportionally over time and honours GEMINI_MAX_RPM as alias', async () => {
    delete process.env.AI_REQUESTS_PER_MINUTE;
    process.env.GEMINI_MAX_RPM = '12';
    expect(resolveTokenBucketConfig().capacity).toBe(12);

    process.env.AI_REQUESTS_PER_MINUTE = '20';
    expect(resolveTokenBucketConfig().capacity).toBe(20);

    const clock = makeClock();
    const bucket = createTokenBucket({
      capacity: 6, // 1 token every 10s
      interactiveReserve: 0,
      interactiveMaxWaitMs: 15_000,
      now: clock.now,
      sleep: clock.sleep,
    });

    for (let i = 0; i < 6; i++) {
      await bucket.acquire('background');
    }
    expect(bucket.getSnapshot().tokens).toBe(0);

    clock.advance(25_000); // refills 2.5 tokens
    expect(bucket.getSnapshot().tokens).toBeCloseTo(2.5, 5);
  });

  it('prevents background calls from consuming the interactive reserve', async () => {
    const clock = makeClock();
    const bucket = createTokenBucket({
      capacity: 10,
      interactiveReserve: 0.2, // 2 tokens reserved for interactive
      interactiveMaxWaitMs: 5000,
      now: clock.now,
      sleep: clock.sleep,
    });

    // Background can take 8 tokens immediately (leaving 2 in reserve)
    for (let i = 0; i < 8; i++) {
      await bucket.acquire('background');
    }
    expect(clock.sleeps).toHaveLength(0);
    expect(bucket.getSnapshot().tokens).toBeCloseTo(2, 5);

    // Interactive can immediately consume the 2 reserved tokens with zero wait
    await bucket.acquire('interactive');
    await bucket.acquire('interactive');
    expect(clock.sleeps).toHaveLength(0);
    expect(bucket.getSnapshot().tokens).toBeCloseTo(0, 5);

    // A background call now must wait for reserve (2) + 1 = 3 tokens = 18s at 10/min
    await bucket.acquire('background');
    expect(clock.sleeps).toEqual([18_000]);
  });

  it('interactive waits at most maxWaitMs then throws AiBusyError; background waits', async () => {
    const clock = makeClock();
    const bucket = createTokenBucket({
      capacity: 6, // 1 token every 10s
      interactiveReserve: 0.2,
      interactiveMaxWaitMs: 4000,
      now: clock.now,
      sleep: clock.sleep,
    });

    // Exhaust all 6 tokens as interactive
    for (let i = 0; i < 6; i++) {
      await bucket.acquire('interactive');
    }

    // Next interactive needs 10s > 4s max wait -> throws AiBusyError immediately
    let caught;
    try {
      await bucket.acquire('interactive');
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(AiBusyError);
    expect(caught.statusCode).toBe(503);
    expect(caught.publicMessage).toMatch(/busy/i);
    expect(caught.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    expect(clock.sleeps).toHaveLength(0);

    // Background call waits patiently until reserve + 1 token is refilled
    await bucket.acquire('background');
    expect(clock.sleeps.length).toBeGreaterThan(0);
  });
});

describe('AI guard circuitBreaker', () => {
  it('enters 429 cooldown honouring Retry-After (default 60s, cap 300s)', () => {
    const clock = makeClock(Date.parse('2026-12-18T12:00:00.000Z'));
    const logger = { warn: vi.fn(), error: vi.fn() };
    const breaker = createCircuitBreaker({ now: clock.now, logger });

    // Default 60s when Retry-After omitted
    expect(breaker.recordRateLimit(null)).toBe(60);
    expect(breaker.getHealth().state).toBe('cooldown');
    expect(breaker.tryAcquire()).toMatchObject({ allowed: false, state: 'cooldown' });
    expect(logger.warn).toHaveBeenCalledTimes(1);

    clock.advance(60_000);
    expect(breaker.getHealth().state).toBe('ok');

    // Cap at 300s
    expect(breaker.recordRateLimit(9999)).toBe(300);
    expect(breaker.tryAcquire().retryAfterSeconds).toBe(300);
    clock.advance(299_000);
    expect(breaker.getHealth().state).toBe('cooldown');
    clock.advance(1000);
    expect(breaker.getHealth().state).toBe('ok');
  });

  it('opens at threshold, allows exactly one half-open probe, doubles open time up to max, closes on success', () => {
    const clock = makeClock(Date.parse('2026-12-18T12:00:00.000Z'));
    const logger = { warn: vi.fn(), error: vi.fn() };
    const breaker = createCircuitBreaker({
      threshold: 3,
      openMs: 60_000,
      maxOpenMs: 180_000,
      now: clock.now,
      logger,
    });

    breaker.recordTransientFailure();
    breaker.recordTransientFailure();
    expect(breaker.getHealth().state).toBe('ok');
    expect(breaker.getHealth().consecutiveFailures).toBe(2);

    breaker.recordTransientFailure();
    expect(breaker.getHealth().state).toBe('open');
    expect(breaker.tryAcquire().allowed).toBe(false);

    // Advance past 60s -> exactly ONE half-open probe is permitted
    clock.advance(60_000);
    const probe = breaker.tryAcquire();
    expect(probe).toEqual({ allowed: true, isProbe: true });
    // Concurrent caller while probe is in flight is blocked
    expect(breaker.tryAcquire()).toMatchObject({ allowed: false, state: 'open' });

    // Probe fails -> reopens with doubled duration (120s)
    breaker.recordTransientFailure({ isProbe: true });
    expect(breaker.getHealth().state).toBe('open');
    clock.advance(119_000);
    expect(breaker.tryAcquire().allowed).toBe(false);
    clock.advance(1000);
    const probe2 = breaker.tryAcquire();
    expect(probe2).toEqual({ allowed: true, isProbe: true });

    // Second probe fails -> doubles capped at maxOpenMs (180s, not 240s)
    breaker.recordTransientFailure({ isProbe: true });
    expect(breaker.tryAcquire().retryAfterSeconds).toBe(180);
    clock.advance(180_000);
    const probe3 = breaker.tryAcquire();
    expect(probe3).toEqual({ allowed: true, isProbe: true });

    // Success closes breaker and resets consecutiveFailures
    breaker.recordSuccess({ isProbe: true });
    expect(breaker.getHealth()).toEqual({
      state: 'ok',
      since: null,
      retryAt: null,
      consecutiveFailures: 0,
    });
  });

  it('records config_error with a single loud error log line', () => {
    const clock = makeClock(Date.parse('2026-12-18T12:00:00.000Z'));
    const logger = { warn: vi.fn(), error: vi.fn() };
    const breaker = createCircuitBreaker({
      configErrorPauseMs: 300_000,
      now: clock.now,
      logger,
    });

    breaker.recordConfigError(401);
    breaker.recordConfigError(403); // already paused -> no duplicate loud log
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(breaker.getHealth().state).toBe('config_error');
    expect(breaker.tryAcquire()).toMatchObject({ allowed: false, state: 'config_error' });

    clock.advance(300_000);
    expect(breaker.getHealth().state).toBe('ok');
  });
});

describe('AI guard usageLog', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('writes strictly allowed columns, strips PII/content, flushes on 2s timer or 50 rows', async () => {
    const batches = [];
    const logger = createUsageLogger({
      enabled: true,
      flushIntervalMs: 2000,
      flushBatchSize: 50,
      insertFn: async (rows) => {
        batches.push(rows);
      },
      logger: { warn: vi.fn() },
    });

    logger.record({
      feature: 'analysis',
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      priority: 'background',
      outcome: 'ok',
      http_status: 200,
      latency_ms: 412,
      attempts: 1,
      prompt_tokens: 120,
      completion_tokens: 60,
      thinking_tokens: 30,
      class_id: '11111111-1111-4111-8111-111111111111',
      school_id: '22222222-2222-4222-8222-222222222222',
      // Forbidden fields that must be stripped:
      student_id: '33333333-3333-4333-8333-333333333333',
      student_name: 'Ama Mensah',
      email: 'ama@example.com',
      student_answer: 'secret answer',
      content: 'secret prompt',
    });

    expect(batches).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2000);
    expect(batches).toHaveLength(1);
    expect(batches[0]).toHaveLength(1);
    expect(Object.keys(batches[0][0]).sort()).toEqual([...ALLOWED_USAGE_COLUMNS].sort());
    expect(JSON.stringify(batches[0][0])).not.toContain('Ama Mensah');
    expect(JSON.stringify(batches[0][0])).not.toContain('secret answer');

    // Batch-size flush at 50 rows
    for (let i = 0; i < 50; i++) {
      logger.record({ feature: 'analysis', outcome: 'ok' });
    }
    await Promise.resolve();
    expect(batches).toHaveLength(2);
    expect(batches[1]).toHaveLength(50);

    logger.dispose();
  });

  it('drops oldest rows beyond 1000 buffered and swallows insert errors', async () => {
    const inserted = [];
    const warn = vi.fn();
    const logger = createUsageLogger({
      enabled: true,
      flushIntervalMs: 60_000,
      flushBatchSize: 2000,
      maxBufferSize: 1000,
      insertFn: async (rows) => {
        inserted.push(...rows);
      },
      logger: { warn },
    });

    for (let i = 0; i < 1025; i++) {
      logger.record({ feature: `f-${i}`, outcome: 'ok' });
    }

    expect(logger.getStats().buffered).toBe(1000);
    expect(logger.getStats().dropped).toBe(25);
    await logger.flush();
    expect(inserted).toHaveLength(1000);
    expect(inserted[0].feature).toBe('f-25');
    expect(inserted[999].feature).toBe('f-1024');

    // Logging failure never throws
    const failingLogger = createUsageLogger({
      enabled: true,
      flushIntervalMs: 60_000,
      insertFn: async () => {
        throw new Error('DB down');
      },
      logger: { warn },
    });
    failingLogger.record({ feature: 'report', outcome: 'ok' });
    const res = await failingLogger.flush();
    expect(res.error).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    failingLogger.dispose();
  });
});

describe('Guarded provider integration (aiGuard + reportAnalysis)', () => {
  it('survives usage-log insert failures without failing the AI call', async () => {
    const loggedRows = [];
    const fakeProvider = {
      name: 'fake',
      analyse: vi.fn(),
      generateJson: vi.fn().mockResolvedValueOnce('{"ok":true}'),
      generateQuestions: vi.fn(),
    };

    const guarded = createGuardedProvider(fakeProvider, {
      defaultModel: 'gemini-3.8-flash',
      usageLogEnabled: true,
      insertUsageRows: async (rows) => {
        loggedRows.push(...rows);
        throw new Error('Simulated telemetry outage');
      },
      logger: { warn: vi.fn(), error: vi.fn() },
    });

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
      provider: 'fake',
      model: 'gemini-3.8-flash',
      priority: 'interactive',
      outcome: 'ok',
      http_status: 200,
      attempts: 1,
      class_id: '11111111-1111-4111-8111-111111111111',
    });
  });

  it('blocks interactive calls with AiUnavailableError on cooldown/open/config_error while background waits', async () => {
    const clock = makeClock();
    const err429 = Object.assign(new Error('rate limited'), {
      status: 429,
      retryAfterSeconds: 20,
    });
    const fakeProvider = {
      name: 'fake',
      analyse: vi.fn(),
      generateJson: vi
        .fn()
        .mockRejectedValueOnce(err429)
        .mockResolvedValueOnce('{"ok":true}'),
      generateQuestions: vi.fn(),
    };

    const guarded = createGuardedProvider(fakeProvider, {
      now: clock.now,
      sleep: clock.sleep,
      usageLogEnabled: false,
      logger: { warn: vi.fn(), error: vi.fn() },
    });

    await expect(guarded.generateJson('s', 'u', { feature: 'test' })).rejects.toThrow();
    expect(guarded.getHealth().state).toBe('cooldown');

    // Interactive fails fast with AiUnavailableError
    await expect(
      guarded.generateJson('s', 'u', { priority: 'interactive', feature: 'report' })
    ).rejects.toBeInstanceOf(AiUnavailableError);

    // Background waits for cooldown and succeeds
    const res = await guarded.generateJson('s', 'u', { priority: 'background', feature: 'analysis' });
    expect(res).toBe('{"ok":true}');
    expect(clock.sleeps).toContain(20_000);
  });

  it('does not trip breaker on non-transient parse errors', async () => {
    const clock = makeClock();
    const fakeProvider = {
      name: 'fake',
      analyse: vi.fn().mockRejectedValue(new Error('Gemini response was not valid JSON')),
      generateJson: vi.fn(),
      generateQuestions: vi.fn(),
    };
    const guarded = createGuardedProvider(fakeProvider, {
      breakerThreshold: 2,
      now: clock.now,
      sleep: clock.sleep,
      usageLogEnabled: false,
      logger: { warn: vi.fn(), error: vi.fn() },
    });

    for (let i = 0; i < 4; i++) {
      await expect(guarded.analyse({}, { feature: 'analysis' })).rejects.toThrow(/not valid JSON/);
    }
    expect(guarded.getHealth().state).toBe('ok');
    expect(guarded.getHealth().consecutiveFailures).toBe(0);
  });

  it('reportAnalysis degrades AiBusyError and AiUnavailableError to deterministic fallback', async () => {
    const candidates = [
      {
        rank: 1,
        topic_key: 'fractions',
        topic: 'Fractions',
        students_attempted: 5,
        evidence: { accuracy: 0.4, attempts: 10, students_affected: 3 },
        root_gaps: ['Common denominator'],
      },
    ];

    for (const err of [new AiBusyError(), new AiUnavailableError()]) {
      const res = await generateReportNarrative({
        className: 'JHS 1A',
        subject: 'Mathematics',
        candidates,
        anonymousStudents: [],
        callModel: async () => {
          throw err;
        },
      });
      expect(res.ai_generated).toBe(false);
      expect(res.status).toBe('fallback');
    }
  });
});
