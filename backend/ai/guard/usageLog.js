// backend/ai/guard/usageLog.js
// Non-blocking buffered writer for public.ai_usage_log.
// Strictly allow-lists columns so prompts, answers, names, or student IDs
// can never enter the table.

const FLUSH_INTERVAL_MS = 2000;
const FLUSH_BATCH_SIZE = 50;
const MAX_BUFFER_SIZE = 1000;

export const ALLOWED_USAGE_COLUMNS = Object.freeze([
  'feature',
  'provider',
  'model',
  'priority',
  'outcome',
  'http_status',
  'latency_ms',
  'attempts',
  'prompt_tokens',
  'completion_tokens',
  'thinking_tokens',
  'class_id',
  'school_id',
]);

export const ALLOWED_OUTCOMES = Object.freeze(
  new Set(['ok', 'error', 'timeout', 'blocked_busy', 'blocked_open', 'blocked_config'])
);

function sanitizeInt(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.max(0, Math.round(value));
}

function sanitizeText(value, maxLen = 120) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLen) : null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeUuid(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return UUID_RE.test(trimmed) ? trimmed : null;
}

/**
 * Strips any unexpected fields and returns a row containing strictly the
 * allowed columns for `public.ai_usage_log`.
 */
export function buildUsageLogRow(raw = {}) {
  const outcome = ALLOWED_OUTCOMES.has(raw.outcome) ? raw.outcome : 'error';
  return {
    feature: sanitizeText(raw.feature, 80) ?? 'unknown',
    provider: sanitizeText(raw.provider, 40),
    model: sanitizeText(raw.model, 80),
    priority: raw.priority === 'interactive' ? 'interactive' : 'background',
    outcome,
    http_status: sanitizeInt(raw.http_status),
    latency_ms: sanitizeInt(raw.latency_ms),
    attempts: sanitizeInt(raw.attempts),
    prompt_tokens: sanitizeInt(raw.prompt_tokens),
    completion_tokens: sanitizeInt(raw.completion_tokens),
    thinking_tokens: sanitizeInt(raw.thinking_tokens),
    class_id: sanitizeUuid(raw.class_id ?? raw.classId),
    school_id: sanitizeUuid(raw.school_id ?? raw.schoolId),
  };
}

function isUsageLogEnabledByEnv() {
  const raw = process.env.AI_USAGE_LOG_ENABLED;
  if (raw !== undefined && String(raw).trim() !== '') {
    return String(raw).trim().toLowerCase() !== 'false';
  }
  // Default off in unit-test runs unless explicitly enabled or an insertFn is injected.
  return process.env.NODE_ENV !== 'test';
}

async function defaultInsertRows(rows) {
  const { default: supabaseAdmin } = await import('../../lib/supabaseAdmin.js');
  const { error } = await supabaseAdmin.from('ai_usage_log').insert(rows);
  if (error) {
    throw new Error(error.message || 'ai_usage_log insert failed');
  }
}

/**
 * Creates a buffered, non-blocking usage logger instance.
 */
export function createUsageLogger(options = {}) {
  const enabled =
    options.enabled !== undefined ? Boolean(options.enabled) : isUsageLogEnabledByEnv();
  const insertFn = options.insertFn ?? defaultInsertRows;
  const flushIntervalMs = options.flushIntervalMs ?? FLUSH_INTERVAL_MS;
  const flushBatchSize = options.flushBatchSize ?? FLUSH_BATCH_SIZE;
  const maxBufferSize = options.maxBufferSize ?? MAX_BUFFER_SIZE;
  const logger = options.logger ?? console;

  const buffer = [];
  let flushTimer = null;
  let activeFlush = null;
  let droppedCount = 0;

  function clearTimer() {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
  }

  function scheduleFlush() {
    if (flushTimer || !enabled) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      void flush();
    }, flushIntervalMs);
    if (typeof flushTimer.unref === 'function') {
      flushTimer.unref();
    }
  }

  async function flush() {
    if (!enabled) {
      buffer.length = 0;
      clearTimer();
      return { flushed: 0, dropped: droppedCount };
    }

    if (activeFlush) {
      return activeFlush;
    }

    if (buffer.length === 0) {
      clearTimer();
      return { flushed: 0, dropped: droppedCount };
    }

    clearTimer();
    const batch = buffer.splice(0, buffer.length);

    activeFlush = (async () => {
      try {
        await insertFn(batch);
        return { flushed: batch.length, dropped: droppedCount };
      } catch (err) {
        logger.warn(
          '[AI UsageLog] Failed to flush usage log batch (swallowed):',
          err?.message || 'unknown error'
        );
        return { flushed: 0, dropped: droppedCount, error: true };
      } finally {
        activeFlush = null;
        if (buffer.length > 0) {
          scheduleFlush();
        }
      }
    })();

    return activeFlush;
  }

  function record(rawRow) {
    if (!enabled) return;
    try {
      const row = buildUsageLogRow(rawRow);
      buffer.push(row);

      if (buffer.length > maxBufferSize) {
        const overflow = buffer.length - maxBufferSize;
        buffer.splice(0, overflow);
        droppedCount += overflow;
      }

      if (buffer.length >= flushBatchSize) {
        void flush();
      } else {
        scheduleFlush();
      }
    } catch {
      // Never throw into AI call paths.
    }
  }

  function getStats() {
    return {
      enabled,
      buffered: buffer.length,
      dropped: droppedCount,
    };
  }

  return {
    record,
    flush,
    getStats,
    dispose: clearTimer,
  };
}
