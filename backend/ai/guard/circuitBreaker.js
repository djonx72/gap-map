// backend/ai/guard/circuitBreaker.js
// Unified state machine for AI provider health:
//   'ok' | 'cooldown' (HTTP 429) | 'open' (transient failures) | 'config_error' (4xx config)

import {
  AI_BREAKER_THRESHOLD,
  AI_BREAKER_OPEN_MS,
  AI_BREAKER_MAX_OPEN_MS,
  AI_CONFIG_ERROR_PAUSE_MS,
} from '../../config/engineConstants.js';

const DEFAULT_COOLDOWN_SEC = 60;
const MAX_COOLDOWN_SEC = 300;
export const CONFIG_ERROR_STATUSES = Object.freeze(new Set([400, 401, 403, 404]));

function parsePositiveInt(raw, fallback) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const parsed = Number.parseInt(String(raw), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function isTransientError(err) {
  if (!err) return false;
  const status = typeof err.status === 'number' ? err.status : null;
  if (status !== null) {
    return status >= 500 && status <= 599;
  }
  const msg = String(err.message || '');
  return err.name === 'AbortError' || /timeout|network/i.test(msg);
}

export function resolveCircuitBreakerConfig(options = {}) {
  const threshold = parsePositiveInt(
    options.threshold ?? process.env.AI_BREAKER_THRESHOLD,
    AI_BREAKER_THRESHOLD
  );
  const openMs = parsePositiveInt(
    options.openMs ?? process.env.AI_BREAKER_OPEN_MS,
    AI_BREAKER_OPEN_MS
  );
  const maxOpenMs = Math.max(
    openMs,
    parsePositiveInt(
      options.maxOpenMs ?? process.env.AI_BREAKER_MAX_OPEN_MS,
      AI_BREAKER_MAX_OPEN_MS
    )
  );
  const configErrorPauseMs = parsePositiveInt(
    options.configErrorPauseMs ?? process.env.AI_CONFIG_ERROR_PAUSE_MS,
    AI_CONFIG_ERROR_PAUSE_MS
  );
  return { threshold, openMs, maxOpenMs, configErrorPauseMs };
}

/**
 * Creates a circuit breaker / cooldown / config-pause state machine.
 *
 * State precedence (highest to lowest):
 *   1. config_error (400/401/403/404)
 *   2. cooldown (429 with Retry-After, default 60s, cap 300s)
 *   3. open (consecutive transient failures >= threshold; single half-open probe)
 *   4. ok
 */
export function createCircuitBreaker(options = {}) {
  const config = resolveCircuitBreakerConfig(options);
  const nowFn = options.now ?? (() => Date.now());
  const logger = options.logger ?? console;

  let consecutiveFailures = 0;
  let currentOpenDurationMs = config.openMs;
  let probeInFlight = false;

  let openSinceMs = null;
  let openUntilMs = 0;

  let cooldownSinceMs = null;
  let cooldownUntilMs = 0;

  let configErrorSinceMs = null;
  let configErrorUntilMs = 0;

  function pruneExpired(now) {
    if (configErrorUntilMs > 0 && now >= configErrorUntilMs) {
      configErrorUntilMs = 0;
      configErrorSinceMs = null;
    }
    if (cooldownUntilMs > 0 && now >= cooldownUntilMs) {
      cooldownUntilMs = 0;
      cooldownSinceMs = null;
    }
  }

  function getHealth() {
    const now = nowFn();
    pruneExpired(now);

    if (configErrorUntilMs > now) {
      return {
        state: 'config_error',
        since: new Date(configErrorSinceMs).toISOString(),
        retryAt: new Date(configErrorUntilMs).toISOString(),
        consecutiveFailures,
      };
    }

    if (cooldownUntilMs > now) {
      return {
        state: 'cooldown',
        since: new Date(cooldownSinceMs).toISOString(),
        retryAt: new Date(cooldownUntilMs).toISOString(),
        consecutiveFailures,
      };
    }

    if (openUntilMs > 0 && (now < openUntilMs || probeInFlight)) {
      return {
        state: 'open',
        since: openSinceMs !== null ? new Date(openSinceMs).toISOString() : null,
        retryAt: openUntilMs > now ? new Date(openUntilMs).toISOString() : null,
        consecutiveFailures,
      };
    }

    return {
      state: 'ok',
      since: null,
      retryAt: null,
      consecutiveFailures,
    };
  }

  /**
   * Checks whether a call is currently allowed.
   * Returns `{ allowed: true, isProbe }` or `{ allowed: false, state, waitMs, retryAfterSeconds }`.
   */
  function tryAcquire() {
    const now = nowFn();
    pruneExpired(now);

    if (configErrorUntilMs > now) {
      const waitMs = configErrorUntilMs - now;
      return {
        allowed: false,
        state: 'config_error',
        waitMs,
        retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)),
      };
    }

    if (cooldownUntilMs > now) {
      const waitMs = cooldownUntilMs - now;
      return {
        allowed: false,
        state: 'cooldown',
        waitMs,
        retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)),
      };
    }

    if (openUntilMs > 0) {
      if (now < openUntilMs) {
        const waitMs = openUntilMs - now;
        return {
          allowed: false,
          state: 'open',
          waitMs,
          retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)),
        };
      }
      // Open window elapsed: allow EXACTLY ONE half-open probe.
      if (!probeInFlight) {
        probeInFlight = true;
        return { allowed: true, isProbe: true };
      }
      // Another call already holds the single probe slot.
      return {
        allowed: false,
        state: 'open',
        waitMs: 500,
        retryAfterSeconds: 1,
      };
    }

    return { allowed: true, isProbe: false };
  }

  function recordSuccess({ isProbe = false } = {}) {
    if (isProbe || openUntilMs > 0) {
      openUntilMs = 0;
      openSinceMs = null;
      probeInFlight = false;
      currentOpenDurationMs = config.openMs;
    }
    consecutiveFailures = 0;
  }

  function recordTransientFailure({ isProbe = false } = {}) {
    const now = nowFn();

    if (isProbe || probeInFlight) {
      probeInFlight = false;
      currentOpenDurationMs = Math.min(config.maxOpenMs, currentOpenDurationMs * 2);
      openSinceMs = now;
      openUntilMs = now + currentOpenDurationMs;
      consecutiveFailures += 1;
      logger.warn(
        `[AI Guard] Half-open probe failed; reopening breaker for ${Math.ceil(currentOpenDurationMs / 1000)}s.`
      );
      return;
    }

    consecutiveFailures += 1;
    if (consecutiveFailures >= config.threshold) {
      currentOpenDurationMs = config.openMs;
      openSinceMs = now;
      openUntilMs = now + currentOpenDurationMs;
      logger.warn(
        `[AI Guard] Circuit breaker opened after ${consecutiveFailures} consecutive transient failures for ${Math.ceil(currentOpenDurationMs / 1000)}s.`
      );
    }
  }

  function releaseProbe({ isProbe = false } = {}) {
    if (isProbe && probeInFlight) {
      probeInFlight = false;
    }
  }

  function recordRateLimit(retryAfterSeconds = null) {
    const now = nowFn();
    const rawSec =
      typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds) && retryAfterSeconds >= 0
        ? Math.ceil(retryAfterSeconds)
        : DEFAULT_COOLDOWN_SEC;
    const delaySec = Math.min(MAX_COOLDOWN_SEC, Math.max(1, rawSec));
    const untilMs = now + delaySec * 1000;
    const isNewCooldown = now >= cooldownUntilMs;

    if (isNewCooldown) {
      cooldownSinceMs = now;
    }
    if (untilMs > cooldownUntilMs) {
      cooldownUntilMs = untilMs;
    }

    if (isNewCooldown) {
      logger.warn(
        `[AI Guard] Rate limited (429/Retry-After): entering ${delaySec}s cooldown (worker-wide cooldown) until ${new Date(cooldownUntilMs).toISOString()}.`
      );
    }
    return delaySec;
  }

  function recordConfigError(status) {
    const now = nowFn();
    const untilMs = now + config.configErrorPauseMs;
    const isNewPause = now >= configErrorUntilMs;

    if (isNewPause) {
      configErrorSinceMs = now;
    }
    if (untilMs > configErrorUntilMs) {
      configErrorUntilMs = untilMs;
    }

    if (isNewPause) {
      const pauseMinutes = Math.round(config.configErrorPauseMs / 60_000);
      logger.error(
        `[AI Guard] AI provider configuration error (status ${status}): pausing AI calls for ${pauseMinutes} minute(s) until ${new Date(configErrorUntilMs).toISOString()}.`
      );
    }
    return config.configErrorPauseMs;
  }

  function getPauseUntilMs() {
    const now = nowFn();
    pruneExpired(now);
    const activeOpenUntil = openUntilMs > now ? openUntilMs : 0;
    return Math.max(configErrorUntilMs, cooldownUntilMs, activeOpenUntil);
  }

  return {
    getHealth,
    tryAcquire,
    recordSuccess,
    recordTransientFailure,
    releaseProbe,
    recordRateLimit,
    recordConfigError,
    getPauseUntilMs,
    config,
  };
}
