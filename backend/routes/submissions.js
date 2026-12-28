import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import { aiLimiter } from '../middleware/rateLimiter.js';
import * as submissionController from '../controllers/submissionController.js';

const router = express.Router();

export const ROUTE_MANIFEST = [
  { method: 'post', path: '/quiz' },
  { method: 'get', path: '/status/:quizId' },
  { method: 'get', path: '/results/:quizId' },
  { method: 'get', path: '/attempts/:quizId' },
];

router.use(verifyToken);

/**
 * @swagger
 * tags:
 *   name: Submissions
 *   description: Student quiz submission, asynchronous AI analysis, status, and student-safe results
 */

/**
 * @swagger
 * /submissions/quiz:
 *   post:
 *     summary: Submit answers for an active published quiz (enrolled student only)
 *     description: >
 *       Saves answers, grades blank/correct/invalid MCQs locally, and queues remaining answers for
 *       background AI diagnosis. Never returns `correct_answer`, private question `explanation`, or
 *       `teacher_report`. Returns 404 with zero partial writes if the class, quiz, or any submitted
 *       question has been soft-deleted.
 *       Rate limiter: `aiLimiter` (15 req / 1 min / user ID) plus global `generalLimiter`.
 *     tags: [Submissions]
 *     security:
 *       - BearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [quiz_id, answers]
 *             properties:
 *               attempt_number:
 *                 type: integer
 *                 minimum: 1
 *                 maximum: 10
 *               quiz_id:
 *                 type: string
 *                 format: uuid
 *               answers:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required: [question_id]
 *                   properties:
 *                     question_id:
 *                       type: string
 *                       format: uuid
 *                     answer_content:
 *                       type: string
 *     responses:
 *       202:
 *         description: Quiz accepted for asynchronous analysis.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SubmissionAccepted'
 *       400:
 *         description: Invalid payload or a submitted question does not belong to this quiz.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Missing or invalid Bearer token.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: Caller is not an enrolled student, or quiz is closed.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Quiz, class, or a submitted quiz question was not found (or soft-deleted/draft).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       429:
 *         description: AI submission rate limit exceeded (aiLimiter).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       500:
 *         description: Unexpected database error.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
// aiLimiter runs AFTER verifyToken so rate limiting is keyed by user ID (not shared school IP).
router.post('/quiz', aiLimiter, submissionController.submitQuiz);

/**
 * @swagger
 * /submissions/status/{quizId}:
 *   get:
 *     summary: Check completion and analysis progress for a quiz (enrolled student only)
 *     description: >
 *       Counts active questions in the quiz and the student's submission/job statuses.
 *       Never exposes `correct_answer`, question `explanation`, or `teacher_report`.
 *       Rate limiter: global `generalLimiter` only.
 *     tags: [Submissions]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: quizId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: attempt
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 10
 *         description: Defaults to the latest submitted attempt.
 *     responses:
 *       200:
 *         description: Student completion and analysis progress counts.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SubmissionStatus'
 *       400:
 *         description: Invalid quizId UUID.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Missing or invalid Bearer token.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: Caller is not an enrolled student.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Quiz not found, draft, or soft-deleted.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       500:
 *         description: Unexpected database error.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get('/status/:quizId', submissionController.getStatus);

/**
 * @swagger
 * /submissions/results/{quizId}:
 *   get:
 *     summary: Fetch student-safe quiz results in quiz order (enrolled student only)
 *     description: >
 *       Returns active questions the student submitted along with AI feedback and `concept_name`.
 *       Correct answers (`correct_answer`) and question `explanation` follow the quiz release setting;
 *       `teacher_report` is never returned.
 *       Rate limiter: global `generalLimiter` only.
 *     tags: [Submissions]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: quizId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: attempt
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 10
 *         description: Defaults to the latest submitted attempt.
 *     responses:
 *       200:
 *         description: Student-safe results array.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 results:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/SubmissionResultItem'
 *       400:
 *         description: Invalid quizId UUID.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Missing or invalid Bearer token.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: Caller is not an enrolled student.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Quiz not found, draft, or soft-deleted.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       500:
 *         description: Unexpected database error.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get('/results/:quizId', submissionController.getResults);

/**
 * @swagger
 * /submissions/attempts/{quizId}:
 *   get:
 *     summary: List the student's attempts and analysis totals for a quiz
 *     description: >
 *       Returns the authenticated student's submitted attempts for an active quiz in ascending
 *       order along with completion and analysis totals. Never exposes `correct_answer`,
 *       question `explanation`, or `teacher_report`. Rate limiter: global `generalLimiter` only.
 *     tags: [Submissions]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: quizId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Attempts in ascending order, with a null score while analysis is pending.
 *       400:
 *         description: Invalid quiz ID.
 *       403:
 *         description: Caller is not an enrolled student.
 *       404:
 *         description: Quiz not found.
 */
router.get('/attempts/:quizId', submissionController.getAttempts);

export default router;
