import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import { writeLimiter } from '../middleware/rateLimiter.js';
import * as questionController from '../controllers/questionController.js';

const router = express.Router();

router.use(verifyToken);

/**
 * @swagger
 * tags:
 *   name: Questions
 *   description: Diagnostic question bank management and student quiz retrieval
 */

/**
 * @swagger
 * /questions:
 *   post:
 *     summary: Create a diagnostic question in an owned class (teacher only)
 *     tags: [Questions]
 *     security:
 *       - BearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [class_id, topic, type, difficulty, content, correct_answer]
 *             properties:
 *               class_id:
 *                 type: string
 *                 format: uuid
 *               topic:
 *                 type: string
 *               type:
 *                 type: string
 *                 enum: [mcq, short, long, math]
 *               difficulty:
 *                 type: string
 *                 enum: [easy, medium, hard]
 *               content:
 *                 type: string
 *               correct_answer:
 *                 type: string
 *               options:
 *                 type: array
 *                 items:
 *                   type: string
 *                 description: Required for mcq questions (exactly 4 options).
 *               explanation:
 *                 type: string
 *                 nullable: true
 *                 description: Optional teacher explanation or marking note.
 *     responses:
 *       201:
 *         description: Question created successfully.
 *       400:
 *         description: Validation failed.
 *       403:
 *         description: Caller does not own the class.
 */
router.post('/', writeLimiter, questionController.createQuestion);

/**
 * @swagger
 * /questions/{classId}:
 *   get:
 *     summary: List all questions for a class including correct answers (owning teacher only)
 *     tags: [Questions]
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
 *         description: Array of class questions.
 *       403:
 *         description: Caller does not own the class.
 */
router.get('/:classId', questionController.listClassQuestions);

/**
 * @swagger
 * /questions/{classId}/quiz:
 *   get:
 *     deprecated: true
 *     summary: "[Deprecated] Fetch student-safe quiz questions belonging to published quizzes (correct_answer excluded)"
 *     description: Deprecated in favour of GET /quizzes/{id}/take. Restricted to questions in at least one published quiz of the class.
 *     tags: [Questions]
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
 *         description: Ordered list of published quiz questions without correct answers.
 *       403:
 *         description: Caller is not an enrolled student.
 */
// @deprecated Use GET /quizzes/:id/take instead.
router.get('/:classId/quiz', questionController.getQuizQuestions);

router.patch('/:id', writeLimiter, questionController.updateQuestion);
router.delete('/:id', writeLimiter, questionController.deleteQuestion);
router.post('/:id/duplicate', writeLimiter, questionController.duplicateQuestion);

export default router;
