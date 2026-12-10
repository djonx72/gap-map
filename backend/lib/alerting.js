/**
 * Lightweight, privacy-safe operational alerting for background worker failures.
 *
 * Reads ALERT_WEBHOOK_URL from the environment (compatible with Slack, Discord,
 * or any JSON webhook receiver). When unset, alerts are silently skipped so dev
 * and offline test environments never make outbound network calls.
 *
 * SECURITY: Callers must NEVER pass student names, IDs, or answer text.
 */

const DEFAULT_ALERT_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes per event key
const ALERT_TIMEOUT_MS = 5000;

const lastSentByEvent = new Map();

/**
 * Resets in-memory alert deduplication state (intended for tests).
 */
export function resetAlertCooldowns() {
  lastSentByEvent.clear();
}

/**
 * Sends a fire-and-forget operational alert if ALERT_WEBHOOK_URL is configured
 * and the event key is outside its deduplication cooldown window.
 *
 * @param {Object} payload
 * @param {string} payload.event - Stable event key used for cooldown deduplication.
 * @param {'warning'|'critical'} [payload.severity='warning']
 * @param {string} payload.summary - Short human-readable summary (no PII).
 * @param {Record<string, unknown>} [payload.details={}] - Aggregate counts / status codes only.
 * @param {Object} [options]
 * @param {string} [options.webhookUrl] - Override ALERT_WEBHOOK_URL (for tests).
 * @param {Function} [options.fetchFn] - Override globalThis.fetch (for tests).
 * @param {Function} [options.now] - Clock function (for tests).
 * @param {number} [options.cooldownMs] - Deduplication cooldown in ms.
 * @returns {Promise<{ sent: boolean, skipped?: string }>}
 */
export async function sendOperationalAlert(
  { event, severity = 'warning', summary, details = {} },
  options = {}
) {
  const webhookUrl = (options.webhookUrl ?? process.env.ALERT_WEBHOOK_URL ?? '').trim();
  if (!webhookUrl) {
    return { sent: false, skipped: 'unconfigured' };
  }

  const nowMs = typeof options.now === 'function' ? options.now() : Date.now();
  const cooldownMs =
    typeof options.cooldownMs === 'number' && options.cooldownMs >= 0
      ? options.cooldownMs
      : DEFAULT_ALERT_COOLDOWN_MS;

  const eventKey = String(event || 'unknown');
  const lastSent = lastSentByEvent.get(eventKey);
  if (lastSent !== undefined && nowMs - lastSent < cooldownMs) {
    return { sent: false, skipped: 'cooldown' };
  }

  lastSentByEvent.set(eventKey, nowMs);

  const label = severity === 'critical' ? '[CRITICAL]' : '[WARNING]';
  const formattedText = `${label} GapMap: ${summary}`;
  const body = JSON.stringify({
    text: formattedText,
    content: formattedText,
    event: eventKey,
    severity,
    summary,
    details,
    timestamp: new Date(nowMs).toISOString(),
  });

  const fetchFn = options.fetchFn ?? globalThis.fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ALERT_TIMEOUT_MS);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  try {
    const res = await fetchFn(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: controller.signal,
    });
    if (!res?.ok) {
      console.warn(`[Alerting] Webhook returned HTTP ${res?.status ?? 'unknown'} for event "${eventKey}".`);
      return { sent: false, skipped: 'http_error' };
    }
    return { sent: true };
  } catch (err) {
    console.warn(`[Alerting] Failed to deliver alert "${eventKey}":`, err?.message || 'network error');
    return { sent: false, skipped: 'network_error' };
  } finally {
    clearTimeout(timer);
  }
}
