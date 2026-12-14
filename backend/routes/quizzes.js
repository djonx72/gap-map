import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import { writeLimiter } from '../middleware/rateLimiter.js';
import * as quizController from '../controllers/quizController.js';

const router = express.Router();

router.use(verifyToken);

/**
 * @swagger
 * tags:
 *   name: Quizzes
 *   description: Named, ordered sets of questions within a class
 */

/**
 * @swagger
 * /quizzes:
 *   post:
 *     summary: Create a draft quiz inside an owned class (teacher only)
 *     tags: [Quizzes]
 *     security:
 *       - BearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [class_id, title]
 *             properties:
 *               class_id:
 *                 type: string
 *                 format: uuid
 *               title:
 *                 type: string
 *                 minLength: 1
 *                 maxLength: 150
 *               due_at:
 *                 type: string
 *                 format: date-time
 *                 nullable: true
 *     responses:
 *       201:
 *         description: Draft quiz created.
 *       400:
 *         description: Validation failed.
 *       403:
 *         description: Caller is not the owning teacher.
 */
router.post('/', writeLimiter, quizController.createQuiz);

/**
 * @swagger
 * /quizzes:
 *   get:
 *     summary: List quizzes for a class (teachers see all statuses; students see published/closed with progress)
 *     tags: [Quizzes]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: query
 *         name: classId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Role-appropriate list of quizzes.
 *       400:
 *         description: Invalid classId query parameter.
 *       403:
 *         description: Caller does not own or is not enrolled in the class.
 */
router.get('/', quizController.listQuizzes);

/**
 * @swagger
 * /quizzes/{id}:
 *   get:
 *     summary: Get a quiz with its ordered questions including correct answers (owning teacher only)
 *     tags: [Quizzes]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Quiz details and ordered questions.
 *       403:
 *         description: Caller is not the owning teacher.
 *       404:
 *         description: Quiz not found.
 */
router.get('/:id', quizController.getQuiz);

/**
 * @swagger
 * /quizzes/{id}:
 *   patch:
 *     summary: Update a quiz title, due_at, or status transition (owning teacher only)
 *     tags: [Quizzes]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               title:
 *                 type: string
 *                 minLength: 1
 *                 maxLength: 150
 *               due_at:
 *                 type: string
 *                 format: date-time
 *                 nullable: true
 *               status:
 *                 type: string
 *                 enum: [draft, published, closed]
 *     responses:
 *       200:
 *         description: Quiz updated.
 *       400:
 *         description: Validation failed or attempting to publish an empty quiz.
 *       403:
 *         description: Caller is not the owning teacher.
 *       404:
 *         description: Quiz not found.
 *       409:
 *         description: Illegal status transition.
 */
router.patch('/:id', writeLimiter, quizController.updateQuiz);
router.delete('/:id', writeLimiter, quizController.deleteQuiz);

/**
 * @swagger
 * /quizzes/{id}/questions:
 *   post:
 *     summary: Add an existing class question to a draft quiz (owning teacher only)
 *     tags: [Quizzes]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [question_id]
 *             properties:
 *               question_id:
 *                 type: string
 *                 format: uuid
 *     responses:
 *       201:
 *         description: Question added to quiz.
 *       400:
 *         description: Question does not belong to the quiz's class.
 *       403:
 *         description: Caller is not the owning teacher.
 *       404:
 *         description: Quiz not found.
 *       409:
 *         description: Quiz is not a draft or question is already in the quiz.
 */
router.post('/:id/questions', writeLimiter, quizController.addQuestion);

/**
 * @swagger
 * /quizzes/{id}/questions/{questionId}:
 *   delete:
 *     summary: Remove a question from a draft quiz (owning teacher only)
 *     tags: [Quizzes]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: path
 *         name: questionId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Question removed from quiz.
 *       403:
 *         description: Caller is not the owning teacher.
 *       404:
 *         description: Quiz or quiz-question link not found.
 *       409:
 *         description: Quiz is not a draft.
 */
router.delete('/:id/questions/:questionId', writeLimiter, quizController.removeQuestion);

/**
 * @swagger
 * /quizzes/{id}/take:
 *   get:
 *     summary: Fetch a published quiz and its student-safe ordered questions (enrolled student only)
 *     tags: [Quizzes]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Quiz metadata and ordered questions without correct_answer.
 *       403:
 *         description: Quiz is closed or caller is not a student.
 *       404:
 *         description: Quiz not found, draft, or caller not enrolled.
 */
router.get('/:id/take', quizController.takeQuiz);

export default router;
