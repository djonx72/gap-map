// backend/ai/guard/tokenBucket.js
// Priority-aware token bucket for AI provider calls.
// Interactive calls can spend the entire capacity (including AI_INTERACTIVE_RESERVE).
// Background calls can only spend tokens above the reserved fraction.

import {
  AI_REQUESTS_PER_MINUTE,
  AI_INTERACTIVE_RESERVE,
  AI_INTERACTIVE_MAX_WAIT_MS,
} from '../../config/engineConstants.js';
import { AiBusyError } from './aiErrors.js';

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parsePositiveNumber(raw, fallback) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseReserve(raw, fallback) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(0.95, Math.max(0, parsed));
}

function parseNonNegativeMs(raw, fallback) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

/**
 * Resolves token bucket configuration from options + env + engineConstants defaults.
 * `GEMINI_MAX_RPM` is honoured as a fallback alias for `AI_REQUESTS_PER_MINUTE`.
 */
export function resolveTokenBucketConfig(options = {}) {
  const rawRpm =
    options.capacity !== undefined
      ? options.capacity
      : process.env.AI_REQUESTS_PER_MINUTE !== undefined &&
          String(process.env.AI_REQUESTS_PER_MINUTE).trim() !== ''
        ? process.env.AI_REQUESTS_PER_MINUTE
        : process.env.GEMINI_MAX_RPM !== undefined &&
            String(process.env.GEMINI_MAX_RPM).trim() !== ''
          ? process.env.GEMINI_MAX_RPM
          : AI_REQUESTS_PER_MINUTE;

  const capacity = parsePositiveNumber(rawRpm, AI_REQUESTS_PER_MINUTE);
  const interactiveReserve = parseReserve(
    options.interactiveReserve ?? process.env.AI_INTERACTIVE_RESERVE,
    AI_INTERACTIVE_RESERVE
  );
  const interactiveMaxWaitMs = parseNonNegativeMs(
    options.interactiveMaxWaitMs ?? process.env.AI_INTERACTIVE_MAX_WAIT_MS,
    AI_INTERACTIVE_MAX_WAIT_MS
  );

  return { capacity, interactiveReserve, interactiveMaxWaitMs };
}

/**
 * Creates a priority-aware token bucket rate limiter.
 *
 * Interactive calls wait at most `interactiveMaxWaitMs`, then throw `AiBusyError`.
 * Background calls wait indefinitely until a token above the reserve is available.
 * Interactive and background calls do NOT block behind each other's wait queue,
 * so interactive callers can always claim the reserved capacity immediately.
 *
 * @param {Object} [options]
 * @param {number} [options.capacity]              - Tokens per minute (capacity & refill).
 * @param {number} [options.interactiveReserve]    - Fraction [0, 0.95] reserved for interactive calls.
 * @param {number} [options.interactiveMaxWaitMs]  - Max wait for interactive calls before AiBusyError.
 * @param {() => number} [options.now]             - Injectable clock (ms).
 * @param {(ms: number) => Promise<void>} [options.sleep] - Injectable sleep.
 */
export function createTokenBucket(options = {}) {
  const { capacity, interactiveReserve, interactiveMaxWaitMs } =
    resolveTokenBucketConfig(options);
  const nowFn = options.now ?? (() => Date.now());
  const sleepFn = options.sleep ?? defaultSleep;

  const refillRatePerMs = capacity / 60_000;
  const reserveTokens = capacity * interactiveReserve;

  let tokens = capacity;
  let lastRefillMs = nowFn();
  // Separate queues per priority so same-priority callers never race on the
  // same deficit calculation, while interactive calls NEVER wait behind
  // background calls waiting on the reserve floor.
  let interactiveQueue = Promise.resolve();
  let backgroundQueue = Promise.resolve();

  function refill() {
    const current = nowFn();
    const elapsed = Math.max(0, current - lastRefillMs);
    if (elapsed > 0) {
      tokens = Math.min(capacity, tokens + elapsed * refillRatePerMs);
      lastRefillMs = current;
    }
  }

  function floorFor(priority) {
    return priority === 'interactive' ? 1 : reserveTokens + 1;
  }

  function waitMsFor(priority) {
    const deficit = floorFor(priority) - tokens;
    if (deficit <= 0) return 0;
    return Math.max(1, Math.ceil(deficit / refillRatePerMs));
  }

  async function acquireUnlocked(priority, shouldStop) {
    const isInteractive = priority === 'interactive';
    const startMs = nowFn();

    while (true) {
      if (typeof shouldStop === 'function' && shouldStop()) {
        return false;
      }

      refill();
      if (tokens >= floorFor(priority)) {
        tokens -= 1;
        return true;
      }

      const neededMs = waitMsFor(priority);
      if (isInteractive) {
        const waitedMs = Math.max(0, nowFn() - startMs);
        const remainingBudgetMs = interactiveMaxWaitMs - waitedMs;
        if (remainingBudgetMs <= 0 || neededMs > remainingBudgetMs) {
          const retryAfterSeconds = Math.max(1, Math.ceil(neededMs / 1000));
          throw new AiBusyError(
            `AI rate limit bucket busy (needed ${neededMs}ms, max wait ${interactiveMaxWaitMs}ms)`,
            { retryAfterSeconds }
          );
        }
        await sleepFn(neededMs);
      } else {
        await sleepFn(neededMs);
      }
    }
  }

  function acquire(priority = 'background', { shouldStop = null } = {}) {
    const isInteractive = priority === 'interactive';
    const run = () => acquireUnlocked(priority, shouldStop);
    if (isInteractive) {
      const next = interactiveQueue.then(run, run);
      interactiveQueue = next.catch(() => {});
      return next;
    }
    const next = backgroundQueue.then(run, run);
    backgroundQueue = next.catch(() => {});
    return next;
  }

  function getSnapshot() {
    refill();
    return {
      capacity,
      tokens,
      reserveTokens,
      interactiveReserve,
      interactiveMaxWaitMs,
    };
  }

  return {
    acquire,
    getSnapshot,
    capacity,
    reserveTokens,
    interactiveMaxWaitMs,
  };
}
