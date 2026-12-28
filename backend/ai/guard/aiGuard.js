// backend/ai/guard/aiGuard.js
// Wraps an AI provider with priority-aware token bucket rate limiting,
// 429 cooldown, circuit breaker, 4xx config-error pause, and non-blocking usage logging.

import { AsyncLocalStorage } from 'node:async_hooks';
import { AiBusyError, AiUnavailableError } from './aiErrors.js';
import { createTokenBucket } from './tokenBucket.js';
import {
  createCircuitBreaker,
  isTransientError,
  CONFIG_ERROR_STATUSES,
} from './circuitBreaker.js';
import { createUsageLogger } from './usageLog.js';

const usageContextStore = new AsyncLocalStorage();

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeOpts(opts) {
  const priority = opts?.priority === 'interactive' ? 'interactive' : 'background';
  const feature =
    typeof opts?.feature === 'string' && opts.feature.trim()
      ? opts.feature.trim()
      : 'unknown';
  return {
    priority,
    feature,
    classId: opts?.classId ?? opts?.class_id ?? null,
    schoolId: opts?.schoolId ?? opts?.school_id ?? null,
  };
}

function classifyBlockedOutcome(state) {
  if (state === 'config_error') return 'blocked_config';
  if (state === 'open') return 'blocked_open';
  return 'blocked_busy';
}

function classifyErrorOutcome(err) {
  if (err instanceof AiBusyError) return 'blocked_busy';
  if (err instanceof AiUnavailableError) return classifyBlockedOutcome(err.state);
  const msg = String(err?.message || '');
  if (err?.name === 'AbortError' || /timeout/i.test(msg)) return 'timeout';
  return 'error';
}

/**
 * Helper invoked by provider implementations (e.g. gemini.js) to attach
 * internal usage metadata (tokens, model, http status, attempts) to the
 * currently executing guarded call without altering any public return shape.
 */
export function reportActiveCallUsage(usage) {
  const sink = usageContextStore.getStore();
  if (typeof sink === 'function') {
    sink(usage);
  }
}

/**
 * Wraps a raw AI provider with rate limiting, cooldown, circuit breaker,
 * config-error pause, and buffered usage logging.
 */
export function createGuardedProvider(provider, options = {}) {
  const nowFn = options.now ?? (() => Date.now());
  const sleepFn = options.sleep ?? defaultSleep;

  const bucket = options.tokenBucket ?? createTokenBucket({
    capacity: options.capacity,
    interactiveReserve: options.interactiveReserve,
    interactiveMaxWaitMs: options.interactiveMaxWaitMs,
    now: nowFn,
    sleep: sleepFn,
  });

  const breaker = options.circuitBreaker ?? createCircuitBreaker({
    threshold: options.breakerThreshold,
    openMs: options.breakerOpenMs,
    maxOpenMs: options.breakerMaxOpenMs,
    configErrorPauseMs: options.configErrorPauseMs,
    now: nowFn,
    logger: options.logger,
  });

  const usageLogger = options.usageLogger ?? createUsageLogger({
    enabled: options.usageLogEnabled,
    insertFn: options.insertUsageRows,
    logger: options.logger,
  });

  const defaultModel = options.defaultModel ?? null;

  async function executeGuarded(rawCall, opts) {
    const { priority, feature, classId, schoolId } = normalizeOpts(opts);
    const startMs = nowFn();

    let capturedUsage = {
      model: defaultModel,
      http_status: null,
      attempts: null,
      prompt_tokens: null,
      completion_tokens: null,
      thinking_tokens: null,
    };

    const logCall = (outcome, extra = {}) => {
      usageLogger.record({
        feature,
        provider: provider?.name ?? null,
        model: extra.model ?? capturedUsage.model,
        priority,
        outcome,
        http_status: extra.http_status ?? capturedUsage.http_status,
        latency_ms: Math.max(0, nowFn() - startMs),
        attempts: extra.attempts ?? capturedUsage.attempts,
        prompt_tokens: capturedUsage.prompt_tokens,
        completion_tokens: capturedUsage.completion_tokens,
        thinking_tokens: capturedUsage.thinking_tokens,
        class_id: classId,
        school_id: schoolId,
      });
    };

    // 1–3. Acquire breaker slot (or wait if background) and token from priority bucket
    let probeAcquired = false;
    while (true) {
      const check = breaker.tryAcquire();
      if (!check.allowed) {
        if (priority === 'interactive') {
          logCall(classifyBlockedOutcome(check.state));
          throw new AiUnavailableError(
            `AI provider blocked (${check.state})`,
            { retryAfterSeconds: check.retryAfterSeconds, state: check.state }
          );
        }
        await sleepFn(check.waitMs);
        continue;
      }

      probeAcquired = Boolean(check.isProbe);

      try {
        await bucket.acquire(priority);
      } catch (err) {
        breaker.releaseProbe({ isProbe: probeAcquired });
        logCall(classifyErrorOutcome(err));
        throw err;
      }

      // Re-verify breaker wasn't opened by a racing call while waiting for a token
      if (probeAcquired) break;
      const recheck = breaker.tryAcquire();
      if (recheck.allowed) {
        probeAcquired = Boolean(recheck.isProbe);
        break;
      }
      if (priority === 'interactive') {
        logCall(classifyBlockedOutcome(recheck.state));
        throw new AiUnavailableError(
          `AI provider blocked (${recheck.state})`,
          { retryAfterSeconds: recheck.retryAfterSeconds, state: recheck.state }
        );
      }
      await sleepFn(recheck.waitMs);
    }

    // 4. Execute underlying provider call with AsyncLocalStorage usage sink
    const onUsage = (meta) => {
      if (!meta || typeof meta !== 'object') return;
      capturedUsage = {
        ...capturedUsage,
        ...(meta.model !== undefined ? { model: meta.model } : {}),
        ...(meta.http_status !== undefined ? { http_status: meta.http_status } : {}),
        ...(meta.attempts !== undefined ? { attempts: meta.attempts } : {}),
        ...(meta.prompt_tokens !== undefined ? { prompt_tokens: meta.prompt_tokens } : {}),
        ...(meta.completion_tokens !== undefined ? { completion_tokens: meta.completion_tokens } : {}),
        ...(meta.thinking_tokens !== undefined ? { thinking_tokens: meta.thinking_tokens } : {}),
      };
    };

    try {
      const result = await usageContextStore.run(onUsage, rawCall);
      breaker.recordSuccess({ isProbe: probeAcquired });
      logCall('ok', {
        http_status: capturedUsage.http_status ?? 200,
        attempts: capturedUsage.attempts ?? 1,
      });
      return result;
    } catch (err) {
      const status = typeof err?.status === 'number' ? err.status : null;
      const attempts = typeof err?.attempts === 'number' ? err.attempts : null;

      if (status === 429) {
        breaker.releaseProbe({ isProbe: probeAcquired });
        breaker.recordRateLimit(err?.retryAfterSeconds ?? null);
      } else if (status !== null && CONFIG_ERROR_STATUSES.has(status)) {
        breaker.releaseProbe({ isProbe: probeAcquired });
        breaker.recordConfigError(status);
      } else if (isTransientError(err)) {
        breaker.recordTransientFailure({ isProbe: probeAcquired });
      } else {
        // Per-job problem (e.g. unparseable output): do not trip breaker
        breaker.releaseProbe({ isProbe: probeAcquired });
      }

      logCall(classifyErrorOutcome(err), { http_status: status, attempts });
      throw err;
    }
  }

  return {
    name: provider?.name ?? 'unknown',
    analyse(input, opts = {}) {
      return executeGuarded(() => provider.analyse(input), opts);
    },
    generateJson(systemPrompt, userMessage, opts = {}) {
      return executeGuarded(() => provider.generateJson(systemPrompt, userMessage), opts);
    },
    generateQuestions(input, opts = {}) {
      return executeGuarded(() => provider.generateQuestions(input), opts);
    },
    getHealth() {
      return breaker.getHealth();
    },
    getPauseUntilMs() {
      return breaker.getPauseUntilMs();
    },
    recordRateLimit(retryAfterSeconds) {
      return breaker.recordRateLimit(retryAfterSeconds);
    },
    recordConfigError(status) {
      return breaker.recordConfigError(status);
    },
    getBucketSnapshot() {
      return bucket.getSnapshot();
    },
    flushUsageLog() {
      return usageLogger.flush();
    },
    getUsageLogStats() {
      return usageLogger.getStats();
    },
  };
}
