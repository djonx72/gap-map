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
 *     summary: Submit quiz answers for AI diagnostic analysis (student only)
 *     tags: [Submissions]
 *     security:
 *       - BearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [answers]
 *             properties:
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
 *       200:
 *         description: Quiz processed; returns student-safe AI feedback (teacher_report excluded).
 *       400:
 *         description: Invalid submission payload.
 *       403:
 *         description: Only students can submit quiz answers.
 *       429:
 *         description: AI submission rate limit exceeded.
 */
// aiLimiter runs AFTER verifyToken so rate limiting is keyed by user ID (not shared school IP).
router.post('/quiz', aiLimiter, submissionController.submitQuiz);

/**
 * @swagger
 * /submissions/status/{classId}:
 *   get:
 *     summary: Check whether the authenticated student has completed a class quiz
 *     tags: [Submissions]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: classId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Completion status ({ completed, answered, total }).
 */
router.get('/status/:classId', submissionController.getStatus);

/**
 * @swagger
 * /submissions/results/{classId}:
 *   get:
 *     summary: Fetch student-safe quiz results for a class (teacher_report excluded)
 *     tags: [Submissions]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: classId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Array of scored question results.
 */
router.get('/results/:classId', submissionController.getResults);

export default router;
