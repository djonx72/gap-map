import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import { diagnosticAnswerLimiter } from '../middleware/rateLimiter.js';
import * as diagnosticsController from '../controllers/diagnosticsController.js';

const router = express.Router();

export const ROUTE_MANIFEST = [
  { method: 'get', path: '/available' },
  { method: 'post', path: '/start' },
  { method: 'post', path: '/:id/answer' },
  { method: 'get', path: '/:id' },
];

router.use(verifyToken);

/**
 * @swagger
 * tags:
 *   name: Diagnostics
 *   description: Student-facing adaptive prerequisite follow-up diagnostic sessions
 */

/**
 * @swagger
 * /diagnostics/available:
 *   get:
 *     summary: List eligible follow-up diagnostic origins for a student's quiz
 *     description: >
 *       Returns up to DIAG_MAX_OFFERED eligible concepts from the student's latest attempt,
 *       with each origin's session status and short conclusion when finished.
 *       Never returns `correct_answer`, `explanation`, or `teacher_report`.
 *     tags: [Diagnostics]
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: quizId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Eligible origin concepts with session status }
 *       400: { description: Invalid quizId }
 *       401: { description: Missing or invalid Bearer token }
 *       403: { description: Student role and class enrollment required }
 *       404: { description: Quiz or class not found }
 */
router.get('/available', diagnosticsController.getAvailable);

/**
 * @swagger
 * /diagnostics/start:
 *   post:
 *     summary: Start or resume a diagnostic follow-up session
 *     description: >
 *       Verifies eligibility and daily cap, resumes an existing session if present,
 *       or creates a new session and returns the first student-safe question.
 *       Never returns `correct_answer`, `explanation`, or `teacher_report`.
 *     tags: [Diagnostics]
 *     security: [{ BearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [quiz_id, concept_id]
 *             properties:
 *               quiz_id: { type: string, format: uuid }
 *               concept_id: { type: string, format: uuid }
 *     responses:
 *       200: { description: Active session question or finished conclusion }
 *       400: { description: Validation error or ineligible concept }
 *       401: { description: Missing or invalid Bearer token }
 *       403: { description: Student role and class enrollment required }
 *       404: { description: Quiz or class not found }
 *       429: { description: Daily diagnostic session cap reached }
 *       503: { description: AI service busy or unavailable }
 */
router.post('/start', diagnosticsController.start);

/**
 * @swagger
 * /diagnostics/{id}/answer:
 *   post:
 *     summary: Submit an answer to the current diagnostic step
 *     description: >
 *       Owner-only (uniform 404 for other students). Idempotent on already-answered `step_order`;
 *       wrong order returns 409. Never returns `correct_answer`, `explanation`, or `teacher_report`.
 *       Rate limiter: `diagnosticAnswerLimiter` (60 req / 10 min / user ID).
 *     tags: [Diagnostics]
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [step_order, answer]
 *             properties:
 *               step_order: { type: integer, minimum: 1 }
 *               answer: { type: string }
 *     responses:
 *       200: { description: Verdict and next question or final plain-language conclusion }
 *       400: { description: Invalid session ID or payload }
 *       401: { description: Missing or invalid Bearer token }
 *       403: { description: Student role required }
 *       404: { description: Diagnostic session not found }
 *       409: { description: Step order conflict or session already finished }
 *       429: { description: Answer rate limit exceeded }
 *       503: { description: AI service busy or unavailable }
 */
router.post('/:id/answer', diagnosticAnswerLimiter, diagnosticsController.answer);

/**
 * @swagger
 * /diagnostics/{id}:
 *   get:
 *     summary: Resume a diagnostic session (current question or conclusion)
 *     description: >
 *       Owner-only (uniform 404 for other students).
 *       Never returns `correct_answer`, `explanation`, or `teacher_report`.
 *     tags: [Diagnostics]
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Active session question or finished conclusion }
 *       400: { description: Invalid session ID }
 *       401: { description: Missing or invalid Bearer token }
 *       403: { description: Student role required }
 *       404: { description: Diagnostic session not found }
 */
router.get('/:id', diagnosticsController.getById);

export default router;
