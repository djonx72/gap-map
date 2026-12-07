import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import { aiLimiter } from '../middleware/rateLimiter.js';
import * as submissionController from '../controllers/submissionController.js';

const router = express.Router();

router.use(verifyToken);

/**
 * @swagger
 * tags:
 *   name: Submissions
 *   description: Student quiz submission, AI analysis, status, and results
 */

/**
 * @swagger
 * /submissions/quiz:
 *   post:
 *     summary: Submit answers for a published quiz for AI diagnostic analysis (student only)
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
 *         description: Quiz accepted for asynchronous analysis ({ quiz_id, total, pending }).
 *       400:
 *         description: Invalid submission payload or question not in quiz.
 *       403:
 *         description: Only enrolled students can submit answers, or quiz is closed.
 *       404:
 *         description: Quiz not found (or still in draft).
 *       429:
 *         description: AI submission rate limit exceeded.
 */
// aiLimiter runs AFTER verifyToken so rate limiting is keyed by user ID (not shared school IP).
router.post('/quiz', aiLimiter, submissionController.submitQuiz);

/**
 * @swagger
 * /submissions/status/{quizId}:
 *   get:
 *     summary: Check whether the authenticated student has completed a quiz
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
 *         description: Completion status ({ total, submitted, done, failed, pending, completed }).
 *       403:
 *         description: Only enrolled students can check quiz status.
 *       404:
 *         description: Quiz not found (or still in draft).
 */
router.get('/status/:quizId', submissionController.getStatus);

/**
 * @swagger
 * /submissions/results/{quizId}:
 *   get:
 *     summary: Fetch student-safe quiz results for a quiz (teacher_report excluded)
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
 *         description: Array of scored question results in quiz order.
 *       403:
 *         description: Only enrolled students can view quiz results.
 *       404:
 *         description: Quiz not found (or still in draft).
 */
router.get('/results/:quizId', submissionController.getResults);

export default router;
