/**
 * rateLimiter.js — centralised rate-limiting middleware (GapMap_Security_Patch_Brief_v1.0).
 *
 * Exported limiters:
 *
 *   generalLimiter  — broad baseline applied globally to every route. (Keyed by IP)
 *   authLimiter     — stricter limiter scoped to /auth/* routes. (Keyed by IP)
 *   aiLimiter       — tightest limiter for routes that call the Gemini AI API.
 *                     Keyed by authenticated user ID (to prevent shared school
 *                     networks from rate-limiting entire classrooms), falling back to IP.
 *   writeLimiter    — limiter for trusted-user write-heavy actions (e.g. creating classes).
 *                     Keyed by authenticated user ID (to prevent shared school
 *                     networks from rate-limiting entire classrooms), falling back to IP.
 *
 * All limiters use the same { error: "..." } response shape as the rest of the
 * app, and emit standard RateLimit-* headers (RFC-compliant) with legacy
 * X-RateLimit-* headers disabled.
 */
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

const keyByUserOrIp = (req, res) => {
  // Prefer the authenticated user's ID so students/teachers sharing a
  // network (e.g. a school computer lab) aren't rate-limited together.
  // Falls back to IP only in the unexpected case req.user isn't set —
  // this should never happen in practice since both limiters below are
  // only ever applied after verifyToken has already run.
  return req.user?.id || ipKeyGenerator(req, res);
};

// ── General — 1500 req / 15 min / IP ─────────────────────────────────────────
// Remains IP-based because it runs globally before any authentication check
// in the middleware chain. Sized generously so a school computer lab sharing a
// single NAT IP is not rate-limited during normal classroom use.
export const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1500,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many requests from this IP. Please wait a moment and try again.',
  },
});

// ── Auth — 15 req / 15 min / User (fallback IP) ───────────────────────────────
// Applied inside routes/auth.js AFTER verifyToken so students signing up from a
// shared school computer lab each get their own bucket instead of colliding on
// one school NAT IP.
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 15,
  keyGenerator: keyByUserOrIp,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error:
      'Too many profile setup attempts. ' +
      'Please wait 15 minutes before trying again.',
  },
});

// ── AI — 15 req / 1 min / User ────────────────────────────────────────────────
// Applied to /submissions/* which triggers calls to the Gemini AI API.
// This is the strictest limiter — AI calls carry both quota and billing risk.
export const aiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 15,
  keyGenerator: keyByUserOrIp,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error:
      'You are submitting answers too quickly. ' +
      'Please wait a moment before submitting again.',
  },
});

// ── Write — 30 req / 15 min / User ────────────────────────────────────────────
// Intended for trusted-user write-heavy actions like creating classes and questions.
export const writeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 30,
  keyGenerator: keyByUserOrIp,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'You are creating too many items too quickly. Please wait a moment.',
  },
});

// ── Report — 5 req / 10 min / User ────────────────────────────────────────────
// Applied exclusively to POST /insights/:classId/report to prevent abuse of
// class-level Gemini report generation while keeping shared school IPs separate.
export const reportLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 5,
  keyGenerator: keyByUserOrIp,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error:
      'You have generated too many class reports recently. ' +
      'Please wait 10 minutes before trying again.',
  },
});

// ── Question Generation — 6 req / 10 min / User ──────────────────────────────
// Applied exclusively to POST /questions/generate to protect AI quota and cost.
export const generateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 6,
  keyGenerator: keyByUserOrIp,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error:
      'You have generated too many question sets recently. ' +
      'Please wait 10 minutes before trying again.',
  },
});

// ── Diagnostic Answer — 60 req / 10 min / User ───────────────────────────────
// Applied to POST /diagnostics/:id/answer to cap grading requests per student.
export const diagnosticAnswerLimiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 60,
  keyGenerator: keyByUserOrIp,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error:
      'You are submitting diagnostic answers too quickly. ' +
      'Please wait a moment before trying again.',
  },
});

export const practiceLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 60,
  keyGenerator: keyByUserOrIp,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'You are submitting practice answers too quickly. Please wait a moment.' },
});
