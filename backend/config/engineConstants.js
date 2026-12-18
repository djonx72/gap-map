export const SOURCE_WEIGHT = Object.freeze({
  quiz: 1,
  diagnostic: 1.5,
  practice: 0.4,
});

export const SESSION_FULL_WEIGHT_ANSWERS = 3;
export const EVIDENCE_DECAY = 0.8;
export const CONFIDENCE_FULL_WEIGHT = 3;
export const MIN_CONFIDENCE_FOR_LEVEL = 0.5;
export const HINT_CREDIT = 0.5;

export const LEVEL = Object.freeze({
  strong: 0.8,
  developing: 0.5,
});

export const GAP_FROM_BELOW = 0.5;
export const GAP_CLOSED_AT_LEAST = 0.7;
export const TREND_DELTA = 0.1;
export const MIN_MEASUREMENTS = 2;

export const DIAG_MAX_QUESTIONS = 6;
export const DIAG_MAX_DEPTH = 3;
export const DIAG_MAX_PER_LEVEL = 3;
export const DIAG_MAX_OFFERED = 3;
export const DIAG_SESSIONS_PER_DAY = 6;

export const PRACTICE_QUESTIONS = 5;
export const PRACTICE_SESSIONS_PER_DAY = 10;

export const POOL_TARGET_VERIFIED_PER_CONCEPT = 6;
export const POOL_FLAG_AFTER_REPORTS = 2;

export const AI_REQUESTS_PER_MINUTE = 60;
export const AI_INTERACTIVE_RESERVE = 0.2;
export const AI_INTERACTIVE_MAX_WAIT_MS = 8000;
export const AI_BREAKER_THRESHOLD = 5;
export const AI_BREAKER_OPEN_MS = 60000;
export const AI_BREAKER_MAX_OPEN_MS = 300000;
export const AI_CONFIG_ERROR_PAUSE_MS = 300000;
