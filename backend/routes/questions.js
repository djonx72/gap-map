import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import { writeLimiter } from '../middleware/rateLimiter.js';
import * as questionController from '../controllers/questionController.js';

const router = express.Router();

export const ROUTE_MANIFEST = [
  { method: 'post', path: '/' },
  { method: 'get', path: '/:classId' },
  { method: 'get', path: '/:classId/quiz' },
  { method: 'patch', path: '/:id' },
  { method: 'delete', path: '/:id' },
  { method: 'post', path: '/:id/duplicate' },
];

router.use(verifyToken);

/**
 * @swagger
 * tags:
 *   name: Questions
 *   description: Diagnostic question bank management, editing, duplication, soft-deletion, and legacy quiz retrieval
 */

/**
 * @swagger
 * /questions:
 *   post:
 *     summary: Create a diagnostic question in an owned class (owning teacher only)
 *     description: >
 *       Creates a question in the teacher's active class, optionally tagged with a `concept_id`
 *       belonging to the class's resolved concept subject.
 *       Rate limiter: `writeLimiter` (30 req / 15 min / user ID) plus global `generalLimiter`.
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
 *                 maxLength: 150
 *               type:
 *                 type: string
 *                 enum: [mcq, short, long, math]
 *               difficulty:
 *                 type: string
 *                 enum: [easy, medium, hard]
 *               content:
 *                 type: string
 *                 maxLength: 5000
 *               correct_answer:
 *                 type: string
 *                 maxLength: 5000
 *               options:
 *                 type: array
 *                 items:
 *                   type: string
 *                 description: Required for mcq questions (exactly 4 non-empty options).
 *               explanation:
 *                 type: string
 *                 nullable: true
 *                 maxLength: 2000
 *               concept_id:
 *                 type: string
 *                 format: uuid
 *                 nullable: true
 *     responses:
 *       201:
 *         description: Question created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 question:
 *                   $ref: '#/components/schemas/Question'
 *       400:
 *         description: Validation failed or invalid/mismatched concept_id.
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
 *         description: Caller does not own the active class.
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
router.post('/', writeLimiter, questionController.createQuestion);

/**
 * @swagger
 * /questions/{classId}:
 *   get:
 *     summary: List active questions for a class including correct answers and concept names (owning teacher only)
 *     description: >
 *       Returns all active (`deleted_at IS NULL`) questions in the teacher's active class.
 *       Rate limiter: global `generalLimiter` only.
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
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 questions:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Question'
 *       400:
 *         description: Invalid class ID.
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
 *         description: Caller does not own the active class.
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
router.get('/:classId', questionController.listClassQuestions);

/**
 * @swagger
 * /questions/{classId}/quiz:
 *   get:
 *     deprecated: true
 *     summary: "[Deprecated] Fetch student-safe active questions belonging to published quizzes (enrolled student only)"
 *     description: >
 *       Deprecated in favour of `GET /quizzes/{id}/take`. Never returns `correct_answer`,
 *       private question `explanation`, `concept_id`, or `teacher_report`.
 *       Rate limiter: global `generalLimiter` only.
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
 *         description: Ordered list of student-safe published quiz questions.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 questions:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/QuizQuestionForTaking'
 *       400:
 *         description: Invalid class ID.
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
// @deprecated Use GET /quizzes/:id/take instead.
router.get('/:classId/quiz', questionController.getQuizQuestions);

/**
 * @swagger
 * /questions/{id}:
 *   patch:
 *     summary: Edit an active question with history-preserving lock rules (owning teacher only)
 *     description: >
 *       If the question has any submission OR belongs to an active published/closed quiz, only
 *       `topic`, `content`, `difficulty`, and `explanation` may change; modifying `correct_answer`,
 *       `options`, `type`, or `concept_id` returns 409. Unused questions allow full edits validated
 *       with the creation validators.
 *       Rate limiter: `writeLimiter` (30 req / 15 min / user ID) plus global `generalLimiter`.
 *     tags: [Questions]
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
 *               topic:
 *                 type: string
 *               content:
 *                 type: string
 *               difficulty:
 *                 type: string
 *                 enum: [easy, medium, hard]
 *               explanation:
 *                 type: string
 *                 nullable: true
 *               correct_answer:
 *                 type: string
 *               options:
 *                 type: array
 *                 nullable: true
 *                 items:
 *                   type: string
 *               type:
 *                 type: string
 *                 enum: [mcq, short, long, math]
 *               concept_id:
 *                 type: string
 *                 format: uuid
 *                 nullable: true
 *     responses:
 *       200:
 *         description: Question updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 question:
 *                   $ref: '#/components/schemas/Question'
 *       400:
 *         description: Invalid question ID or validation failed.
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
 *         description: Profile or active question not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       409:
 *         description: Question has been used (live quiz or submissions); structural fields are locked.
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
 *     summary: Soft-delete an active question (owning teacher only)
 *     description: >
 *       Sets `deleted_at = now()`. Unlinks and reorders any draft quiz containing the question.
 *       If the question belongs to a published or closed quiz, soft-delete still succeeds and
 *       returns a `warning` string for the client.
 *       Rate limiter: `writeLimiter` (30 req / 15 min / user ID) plus global `generalLimiter`.
 *     tags: [Questions]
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
 *         description: Question soft-deleted (with optional published-quiz warning).
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 deleted:
 *                   type: boolean
 *                 id:
 *                   type: string
 *                   format: uuid
 *                 warning:
 *                   type: string
 *                   nullable: true
 *       400:
 *         description: Invalid question ID.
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
 *         description: Profile or active question not found.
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
router.patch('/:id', writeLimiter, questionController.updateQuestion);
router.delete('/:id', writeLimiter, questionController.deleteQuestion);

/**
 * @swagger
 * /questions/{id}/duplicate:
 *   post:
 *     summary: Duplicate an active question in the same class (owning teacher only)
 *     description: >
 *       Creates an independent copy in the same class with the same fields and `concept_id`,
 *       with no quiz membership and no submissions.
 *       Rate limiter: `writeLimiter` (30 req / 15 min / user ID) plus global `generalLimiter`.
 *     tags: [Questions]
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
 *       201:
 *         description: Independent copy created.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 question:
 *                   $ref: '#/components/schemas/Question'
 *       400:
 *         description: Invalid question ID.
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
 *         description: Profile or active question not found.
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
router.post('/:id/duplicate', writeLimiter, questionController.duplicateQuestion);

export default router;
