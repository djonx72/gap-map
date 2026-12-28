import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import { writeLimiter } from '../middleware/rateLimiter.js';
import * as classController from '../controllers/classController.js';

const router = express.Router();

export const ROUTE_MANIFEST = [
  { method: 'post', path: '/join' },
  { method: 'post', path: '/' },
  { method: 'get', path: '/school' },
  { method: 'get', path: '/' },
  { method: 'get', path: '/:id' },
  { method: 'patch', path: '/:id' },
  { method: 'delete', path: '/:id' },
  { method: 'get', path: '/:id/concept-suggestions' },
  { method: 'post', path: '/:id/concept-suggestions/review' },
  { method: 'delete', path: '/:id/students/:studentId' },
  { method: 'get', path: '/:id/analyses/health' },
  { method: 'post', path: '/:id/analyses/retry' },
];

router.use(verifyToken);

/**
 * @swagger
 * tags:
 *   name: Classes
 *   description: Class creation, editing, soft-deletion, enrolment, roster removal, and school browsing
 */

/**
 * @swagger
 * /classes/join:
 *   post:
 *     summary: Enrol a student in an active class using a 6-character class code (student only)
 *     description: >
 *       Enrols the authenticated student in a matching active class within their own school.
 *       Deleted classes return the same 404 as unknown codes.
 *       Rate limiter: `writeLimiter` (30 req / 15 min / user ID) plus global `generalLimiter`.
 *     tags: [Classes]
 *     security:
 *       - BearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [class_code]
 *             properties:
 *               class_code:
 *                 type: string
 *                 example: ABC234
 *     responses:
 *       201:
 *         description: Student enrolled in the class.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 class:
 *                   $ref: '#/components/schemas/Class'
 *       400:
 *         description: Invalid class code format.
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
 *         description: Only students can join classes.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Profile not found, or class code not found in the student's school (including deleted classes).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       409:
 *         description: Student is already enrolled in this class.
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
router.post('/join', writeLimiter, classController.joinClass);

/**
 * @swagger
 * /classes:
 *   post:
 *     summary: Create a new class (teacher only)
 *     description: >
 *       Creates a class in the teacher's school with a unique 6-character join code.
 *       Rate limiter: `writeLimiter` (30 req / 15 min / user ID) plus global `generalLimiter`.
 *     tags: [Classes]
 *     security:
 *       - BearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, subject, class_level]
 *             properties:
 *               name:
 *                 type: string
 *                 maxLength: 200
 *                 example: JHS 2A Mathematics
 *               subject:
 *                 type: string
 *                 maxLength: 200
 *                 example: Mathematics
 *               class_level:
 *                 type: string
 *                 enum: [primary_1, primary_2, primary_3, primary_4, primary_5, primary_6, jhs_1, jhs_2, jhs_3]
 *     responses:
 *       201:
 *         description: Class created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 class:
 *                   $ref: '#/components/schemas/Class'
 *       400:
 *         description: Missing or invalid fields.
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
 *         description: Only teachers can create classes.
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
 *     summary: List active classes owned by the authenticated teacher (teacher only)
 *     description: >
 *       Returns active classes (`deleted_at IS NULL`) ordered by creation date descending.
 *       Rate limiter: global `generalLimiter` only.
 *     tags: [Classes]
 *     security:
 *       - BearerAuth: []
 *     responses:
 *       200:
 *         description: Array of classes owned by the teacher.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 classes:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Class'
 *       401:
 *         description: Missing or invalid Bearer token.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: Only teachers can list classes.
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
router.post('/', writeLimiter, classController.createClass);

/**
 * @swagger
 * /classes/school:
 *   get:
 *     summary: Browse all active classes in the student's school without class codes (student only)
 *     description: >
 *       Returns active classes in the student's school with `teacher_name` and `is_enrolled`
 *       (never returns `class_code`).
 *       Rate limiter: global `generalLimiter` only.
 *     tags: [Classes]
 *     security:
 *       - BearerAuth: []
 *     responses:
 *       200:
 *         description: List of active classes in the student's school.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 classes:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Class'
 *       401:
 *         description: Missing or invalid Bearer token.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: Only students can browse school classes.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Profile not found or student not linked to a school.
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
router.get('/school', classController.browseSchoolClasses);
router.get('/', classController.listClasses);

/**
 * @swagger
 * /classes/{id}:
 *   get:
 *     summary: Get active class details (owning teacher or enrolled student)
 *     description: >
 *       Returns the class object. For enrolled students, `class_code` is omitted and `teacher_name`
 *       is attached. Soft-deleted or inaccessible classes return a generic 404.
 *       Rate limiter: global `generalLimiter` only.
 *     tags: [Classes]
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
 *         description: Class object.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 class:
 *                   $ref: '#/components/schemas/Class'
 *       400:
 *         description: Invalid class ID UUID.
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
 *       404:
 *         description: Class not found, soft-deleted, or student not enrolled.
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
 *     summary: Update an active class's name, subject, or level (owning teacher only)
 *     description: >
 *       Updates `name`, `subject`, and/or `class_level` using the creation validators. Subject and level
 *       changes are rejected with 409 once any submission exists for the class.
 *       Rate limiter: `writeLimiter` (30 req / 15 min / user ID) plus global `generalLimiter`.
 *     tags: [Classes]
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
 *               name:
 *                 type: string
 *                 maxLength: 200
 *               subject:
 *                 type: string
 *                 maxLength: 200
 *               class_level:
 *                 type: string
 *                 enum: [primary_1, primary_2, primary_3, primary_4, primary_5, primary_6, jhs_1, jhs_2, jhs_3]
 *     responses:
 *       200:
 *         description: Class updated successfully.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 class:
 *                   $ref: '#/components/schemas/Class'
 *       400:
 *         description: Invalid class ID or validation failed.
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
 *         description: Caller is not the owning teacher (or class is deleted).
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
 *       409:
 *         description: Subject cannot change once students have submitted answers.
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
 *     summary: Soft-delete an active class (owning teacher only)
 *     description: >
 *       Sets `deleted_at = now()` on the class. History is kept in the database but hidden from
 *       all views, and the `class_code` remains reserved and cannot be joined.
 *       Rate limiter: `writeLimiter` (30 req / 15 min / user ID) plus global `generalLimiter`.
 *     tags: [Classes]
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
 *         description: Class soft-deleted.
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
 *         description: Caller is not the owning teacher (or class already deleted).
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
 */
router.get('/:id', classController.getClass);
router.patch('/:id', writeLimiter, classController.updateClass);
router.delete('/:id', writeLimiter, classController.deleteClass);

/**
 * @swagger
 * /classes/{id}/concept-suggestions:
 *   get:
 *     summary: List unreviewed AI concept suggestions for a teacher's class
 *     description: Returns case-insensitively grouped suggestions with counts and up to three example questions. Student identities are not included.
 *     tags: [Classes]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: Pending suggestions for the owned class.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 suggestions:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       key: { type: string }
 *                       suggested_concept: { type: string }
 *                       count: { type: integer }
 *                       examples:
 *                         type: array
 *                         items:
 *                           type: object
 *                           properties:
 *                             question_id: { type: string, format: uuid }
 *                             topic: { type: string }
 *                             content: { type: string }
 *                       merge_targets:
 *                         type: array
 *                         items:
 *                           type: object
 *                           properties:
 *                             id: { type: string, format: uuid }
 *                             name: { type: string }
 *       401:
 *         description: Missing or invalid Bearer token.
 *       403:
 *         description: Caller is not a teacher.
 *       404:
 *         description: Profile or class not found.
 *       500:
 *         description: Could not load suggestions.
 */
router.get('/:id/concept-suggestions', classController.listConceptSuggestions);

/**
 * @swagger
 * /classes/{id}/concept-suggestions/review:
 *   post:
 *     summary: Approve, merge, or dismiss a suggested concept
 *     description: Approve creates a school-scoped concept; merge uses a compatible existing concept. Matching analyses are updated. Questions are tagged only when tag_questions is true.
 *     tags: [Classes]
 *     security:
 *       - BearerAuth: []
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
 *             required: [suggestion, action]
 *             properties:
 *               suggestion: { type: string }
 *               action: { type: string, enum: [approve, merge, dismiss] }
 *               name: { type: string, description: Optional approved concept name override. }
 *               concept_id: { type: string, format: uuid, description: Required for merge. }
 *               tag_questions: { type: boolean, default: false }
 *     responses:
 *       200:
 *         description: Suggestion review saved.
 *       400:
 *         description: Invalid action or incompatible concept.
 *       401:
 *         description: Missing or invalid Bearer token.
 *       403:
 *         description: Caller is not a teacher.
 *       404:
 *         description: Profile, class, or suggestion not found.
 *       409:
 *         description: Suggestion was already reviewed.
 *       429:
 *         description: Write rate limit exceeded.
 *       500:
 *         description: Could not save suggestion review.
 */
router.post('/:id/concept-suggestions/review', writeLimiter, classController.reviewConceptSuggestion);

/**
 * @swagger
 * /classes/{id}/students/{studentId}:
 *   delete:
 *     summary: Remove a student from a class (owning teacher only)
 *     description: >
 *       Hard-deletes ONLY the `class_enrollments` row. Submissions and analyses are preserved;
 *       the student loses access immediately and disappears from class analytics, and their
 *       history automatically reappears if they rejoin with the class code.
 *       Rate limiter: `writeLimiter` (30 req / 15 min / user ID) plus global `generalLimiter`.
 *     tags: [Classes]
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
 *         name: studentId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       204:
 *         description: Student enrollment removed.
 *       400:
 *         description: Invalid class ID or student ID.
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
 *         description: Profile not found, or student is not enrolled in this class.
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
router.delete('/:id/students/:studentId', writeLimiter, classController.removeStudent);

/**
 * @swagger
 * /classes/{id}/analyses/health:
 *   get:
 *     summary: Get analysis queue and AI service health for a class (owning teacher only)
 *     description: >
 *       Returns counts of pending, processing, and failed analysis jobs for the class's
 *       active questions, the current in-process AI guard state (`ok`, `cooldown`, `open`,
 *       or `config_error`), the latest sanitized error code/reason (never student content),
 *       and a `healthy` boolean. Rate limiter: global `generalLimiter` only.
 *     tags: [Classes]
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
 *         description: Class analysis health snapshot.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 counts:
 *                   type: object
 *                   properties:
 *                     pending:
 *                       type: integer
 *                     processing:
 *                       type: integer
 *                     failed:
 *                       type: integer
 *                 ai:
 *                   type: object
 *                   properties:
 *                     state:
 *                       type: string
 *                       enum: [ok, cooldown, open, config_error]
 *                     since:
 *                       type: string
 *                       nullable: true
 *                     retryAt:
 *                       type: string
 *                       nullable: true
 *                     consecutiveFailures:
 *                       type: integer
 *                 last_error:
 *                   type: string
 *                   nullable: true
 *                 healthy:
 *                   type: boolean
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
 *       500:
 *         description: Unexpected database error.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get('/:id/analyses/health', classController.getAnalysisHealth);

/**
 * @swagger
 * /classes/{id}/analyses/retry:
 *   post:
 *     summary: Requeue all failed analysis jobs for a class (owning teacher only)
 *     description: >
 *       Resets failed `analysis_jobs` belonging to the class's active questions and quizzes
 *       back to `pending` with `attempts = 0` so the background worker retries them automatically.
 *       Rate limiter: `writeLimiter` (30 req / 15 min / user ID) plus global `generalLimiter`.
 *     tags: [Classes]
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
 *         description: Number of failed analysis jobs requeued.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 requeued:
 *                   type: integer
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
 */
router.post('/:id/analyses/retry', writeLimiter, classController.retryAnalyses);

export default router;
