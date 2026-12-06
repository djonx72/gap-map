/**
 * logger.js — request/response logging middleware using morgan.
 *
 * Two formats are used:
 *  - In development: "dev" — concise, colour-coded output per request.
 *  - In production:  "combined" — full Apache-style log line for log aggregators.
 *
 * Additionally, a tiny custom token logs the parsed JSON body so you can see
 * exactly what payload reached the server (passwords are scrubbed).
 */
import morgan from 'morgan';

// ── Custom token: JSON body (sensitive fields redacted) ───────────────────────
const sensitiveFieldSet = new Set([
  'password',
  'new_password',
  'token',
  'api_key',
  'email',
  'student_answer',
  'answer_content',
  'correct_answer',
  'content',
  'teacher_report',
  'explanation',
  'root_gap',
]);

/**
 * Recursively clones a value while replacing any sensitive keys (including
 * nested objects and arrays like `answers[].answer_content`) with '[REDACTED]'.
 * Does not mutate `req.body`.
 */
export function redactSensitive(value, depth = 0) {
  if (depth > 8 || value === null || typeof value !== 'object') {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitive(item, depth + 1));
  }

  const safe = {};
  for (const [key, val] of Object.entries(value)) {
    if (sensitiveFieldSet.has(key)) {
      safe[key] = '[REDACTED]';
    } else {
      safe[key] = redactSensitive(val, depth + 1);
    }
  }
  return safe;
}

morgan.token('body', (req) => {
  if (!req.body || Object.keys(req.body).length === 0) return '-';
  return JSON.stringify(redactSensitive(req.body));
});

// ── Format strings ─────────────────────────────────────────────────────────────
const DEV_FORMAT =
  ':method :url :status :response-time ms — body: :body';

const PROD_FORMAT =
  ':remote-addr - :remote-user [:date[clf]] ":method :url HTTP/:http-version" :status :res[content-length] ":referrer" ":user-agent" :response-time ms';

const format = process.env.NODE_ENV === 'production' ? PROD_FORMAT : DEV_FORMAT;

// ── Skip logging for health-check endpoint to reduce noise ────────────────────
const skip = (req) => req.url === '/' && req.method === 'GET';

const logger = morgan(format, { skip });

export default logger;
