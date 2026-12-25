import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import { writeLimiter } from '../middleware/rateLimiter.js';
import * as quizController from '../controllers/quizController.js';

const router = express.Router();

export const ROUTE_MANIFEST = [
  { method: 'post', path: '/' },
  { method: 'get', path: '/' },
  { method: 'get', path: '/:id' },
  { method: 'patch', path: '/:id' },
  { method: 'delete', path: '/:id' },
  { method: 'post', path: '/:id/questions' },
  { method: 'delete', path: '/:id/questions/:questionId' },
  { method: 'get', path: '/:id/take' },
];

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
 *     summary: Create a draft quiz inside an owned active class (owning teacher only)
 *     description: >
 *       Creates a new quiz in `draft` status with `question_count: 0`.
 *       Rate limiter: `writeLimiter` (30 req / 15 min / user ID) plus global `generalLimiter`.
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
 *               max_attempts:
 *                 type: integer
 *                 minimum: 1
 *                 maximum: 10
 *               show_correct_after:
 *                 type: string
 *                 enum: [never, submitted, closed]
 *     responses:
 *       201:
 *         description: Draft quiz created.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 quiz:
 *                   $ref: '#/components/schemas/Quiz'
 *       400:
 *         description: Validation failed.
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
 *         description: Caller is not the owning teacher.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Profile not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       429:
 *         description: Write rate limit exceeded (writeLimiter).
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
 *   get:
 *     summary: List active quizzes for an active class (owning teacher or enrolled student)
 *     description: >
 *       Teachers receive all active quizzes (draft, published, closed) with active `question_count`.
 *       Students receive published and closed active quizzes with active `question_count`,
 *       `answered_count`, `submitted_count`, `pending_count`, and `completed` — never `correct_answer`,
 *       private question `explanation`, or `teacher_report`.
 *       Rate limiter: global `generalLimiter` only.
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
 *         description: Role-appropriate list of active quizzes.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 quizzes:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Quiz'
 *       400:
 *         description: Invalid classId query parameter.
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
 *         description: Caller does not own or is not enrolled in the class.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Profile or active class not found.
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
router.post('/', writeLimiter, quizController.createQuiz);
router.get('/', quizController.listQuizzes);

/**
 * @swagger
 * /quizzes/{id}:
 *   get:
 *     summary: Get an active quiz with its ordered active questions including correct answers (owning teacher only)
 *     description: >
 *       Returns the quiz and its active questions in position order (with `correct_answer` and `concept_name`).
 *       Rate limiter: global `generalLimiter` only.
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
 *         description: Quiz details and ordered active questions.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 quiz:
 *                   allOf:
 *                     - $ref: '#/components/schemas/Quiz'
 *                     - type: object
 *                       properties:
 *                         questions:
 *                           type: array
 *                           items:
 *                             $ref: '#/components/schemas/Question'
 *       400:
 *         description: Invalid quiz ID.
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
 *         description: Caller is not the owning teacher.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Quiz not found (or soft-deleted).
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
 *   patch:
 *     summary: Update a quiz title, due_at, or status transition (owning teacher only)
 *     description: >
 *       Allowed transitions: `draft -> published` (requires at least one active question),
 *       `published -> closed`, and `closed -> published`.
 *       Rate limiter: `writeLimiter` (30 req / 15 min / user ID) plus global `generalLimiter`.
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
 *               max_attempts:
 *                 type: integer
 *                 minimum: 1
 *                 maximum: 10
 *               show_correct_after:
 *                 type: string
 *                 enum: [never, submitted, closed]
 *               status:
 *                 type: string
 *                 enum: [draft, published, closed]
 *     responses:
 *       200:
 *         description: Quiz updated.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 quiz:
 *                   $ref: '#/components/schemas/Quiz'
 *       400:
 *         description: Validation failed or attempting to publish a quiz with zero active questions.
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
 *         description: Caller is not the owning teacher.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Quiz not found (or soft-deleted).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       409:
 *         description: Illegal status transition.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       429:
 *         description: Write rate limit exceeded (writeLimiter).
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
 *   delete:
 *     summary: Soft-delete an active quiz in any status (owning teacher only)
 *     description: >
 *       Sets `deleted_at = now()` on the quiz regardless of status (draft, published, or closed).
 *       Submissions stay in the database but disappear from all views and analytics.
 *       Rate limiter: `writeLimiter` (30 req / 15 min / user ID) plus global `generalLimiter`.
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
 *       204:
 *         description: Quiz soft-deleted.
 *       400:
 *         description: Invalid quiz ID.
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
 *         description: Caller is not the owning teacher.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Quiz not found (or already soft-deleted).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       429:
 *         description: Write rate limit exceeded (writeLimiter).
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
router.get('/:id', quizController.getQuiz);
router.patch('/:id', writeLimiter, quizController.updateQuiz);
router.delete('/:id', writeLimiter, quizController.deleteQuiz);

/**
 * @swagger
 * /quizzes/{id}/questions:
 *   post:
 *     summary: Add an active class question to a draft quiz (owning teacher only)
 *     description: >
 *       Appends an active question belonging to the same class to a draft quiz.
 *       Rate limiter: `writeLimiter` (30 req / 15 min / user ID) plus global `generalLimiter`.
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
 *         description: Invalid ID or question does not belong to this active class.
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
 *         description: Caller is not the owning teacher.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Quiz not found (or soft-deleted).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       409:
 *         description: Quiz is not a draft or question is already in the quiz.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       429:
 *         description: Write rate limit exceeded (writeLimiter).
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
router.post('/:id/questions', writeLimiter, quizController.addQuestion);

/**
 * @swagger
 * /quizzes/{id}/questions/{questionId}:
 *   delete:
 *     summary: Remove a question from a draft quiz (owning teacher only)
 *     description: >
 *       Deletes the `quiz_questions` link from a draft quiz.
 *       Rate limiter: `writeLimiter` (30 req / 15 min / user ID) plus global `generalLimiter`.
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
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessMessage'
 *       400:
 *         description: Invalid quiz ID or question ID.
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
 *         description: Caller is not the owning teacher.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Quiz or quiz-question link not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       409:
 *         description: Quiz is not a draft.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       429:
 *         description: Write rate limit exceeded (writeLimiter).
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
router.delete('/:id/questions/:questionId', writeLimiter, quizController.removeQuestion);

/**
 * @swagger
 * /quizzes/{id}/take:
 *   get:
 *     summary: Fetch a published quiz and its student-safe ordered active questions (enrolled student only)
 *     description: >
 *       Returns quiz metadata and ordered active questions for taking. Never returns `correct_answer`,
 *       private question `explanation`, `concept_id`, or `teacher_report`. Returns an identical 404
 *       for unknown, draft, soft-deleted, or non-enrolled quizzes.
 *       Rate limiter: global `generalLimiter` only.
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
 *         description: Quiz metadata and ordered student-safe questions.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 quiz:
 *                   $ref: '#/components/schemas/Quiz'
 *                 questions:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/QuizQuestionForTaking'
 *       400:
 *         description: Invalid quiz ID.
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
 *         description: Quiz is closed or caller is not a student.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Quiz not found, draft, soft-deleted, or student not enrolled.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       409:
 *         description: No attempts left.
 *       500:
 *         description: Unexpected database error.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get('/:id/take', quizController.takeQuiz);

export default router;
