// backend/ai/guard/aiErrors.js
// Typed errors thrown by the AI guard when requests are shed or blocked.

/**
 * Thrown when an interactive call cannot acquire a rate-limit token within
 * AI_INTERACTIVE_MAX_WAIT_MS.
 */
export class AiBusyError extends Error {
  constructor(
    message = 'AI service is busy (rate limit budget exhausted)',
    { retryAfterSeconds = 5 } = {}
  ) {
    super(message);
    this.name = 'AiBusyError';
    this.statusCode = 503;
    this.publicMessage = 'The AI service is busy right now. Please try again shortly.';
    this.retryAfterSeconds =
      typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds) && retryAfterSeconds >= 1
        ? Math.ceil(retryAfterSeconds)
        : 5;
  }
}

/**
 * Thrown when the AI guard refuses an interactive call immediately because the
 * provider is in 'cooldown', 'open', or 'config_error' state.
 */
export class AiUnavailableError extends Error {
  constructor(
    message = 'AI service is temporarily unavailable',
    { retryAfterSeconds = 60, state = 'open' } = {}
  ) {
    super(message);
    this.name = 'AiUnavailableError';
    this.statusCode = 503;
    this.publicMessage = 'The AI service is temporarily unavailable. Please try again later.';
    this.retryAfterSeconds =
      typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds) && retryAfterSeconds >= 1
        ? Math.ceil(retryAfterSeconds)
        : 60;
    this.state = state;
  }
}
