import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import { reportLimiter, writeLimiter } from '../middleware/rateLimiter.js';
import * as insightsController from '../controllers/insightsController.js';
import * as profileController from '../controllers/profileController.js';

const router = express.Router();

export const ROUTE_MANIFEST = [
  { method: 'get', path: '/:classId/roster' },
  { method: 'get', path: '/:classId/dashboard' },
  { method: 'get', path: '/:classId/overview' },
  { method: 'get', path: '/:classId/heatmap' },
  { method: 'get', path: '/:classId/students/:studentId' },
  { method: 'get', path: '/:classId/students/:studentId/profile' },
  { method: 'get', path: '/:classId/students/:studentId/trajectory' },
  { method: 'get', path: '/:classId/trajectory' },
  { method: 'get', path: '/:classId/topic' },
  { method: 'get', path: '/:classId/report' },
  { method: 'post', path: '/:classId/report' },
  { method: 'post', path: '/:classId/retry-analysis' },
];

router.use(verifyToken);

/**
 * @swagger
 * tags:
 *   name: Insights
 *   description: Teacher-only class mastery analytics, roster, drill-downs, and persisted AI gap reports
 */

/**
 * @swagger
 * /insights/{classId}/roster:
 *   get:
 *     summary: Student roster with per-quiz completion and overdue status (owning teacher only)
 *     description: >
 *       Returns currently enrolled students ordered by name ascending and active published/closed
 *       quizzes with completion and overdue flags. Rate limiter: global `generalLimiter` only.
 *     tags: [Insights]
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
 *         description: Roster students and published/closed quizzes.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Roster'
 *       400:
 *         description: Invalid classId UUID.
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
 *         description: Only the owning teacher can view class insights.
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
router.get('/:classId/roster', insightsController.getClassRoster);

/**
 * @swagger
 * /insights/{classId}/dashboard:
 *   get:
 *     summary: Fetch class overview and mastery heatmap in a single dataset load (owning teacher only)
 *     description: >
 *       Returns `{ overview, heatmap }` scoped by optional `quizId` and `groupBy`.
 *       Rate limiter: global `generalLimiter` only.
 *     tags: [Insights]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: classId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: quizId
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: groupBy
 *         schema:
 *           type: string
 *           enum: [topic, concept]
 *       - in: query
 *         name: attempt
 *         schema:
 *           type: string
 *           enum: [latest, first, best]
 *           default: latest
 *     responses:
 *       200:
 *         description: Combined overview and heatmap payload.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 overview:
 *                   $ref: '#/components/schemas/Overview'
 *                 heatmap:
 *                   $ref: '#/components/schemas/Heatmap'
 *       400:
 *         description: Invalid classId, quizId, or groupBy parameter.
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
 *         description: Only the owning teacher can view class insights.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Profile, active class, or active quiz not found.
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
router.get('/:classId/dashboard', insightsController.getClassDashboard);

/**
 * @swagger
 * /insights/{classId}/overview:
 *   get:
 *     summary: High-level class mastery metrics, top_gaps, and needs_attention (owning teacher only)
 *     description: >
 *       Supports optional `quizId` and `groupBy` (`topic` default or `concept`).
 *       Rate limiter: global `generalLimiter` only.
 *     tags: [Insights]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: classId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: quizId
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: groupBy
 *         schema:
 *           type: string
 *           enum: [topic, concept]
 *       - in: query
 *         name: attempt
 *         schema:
 *           type: string
 *           enum: [latest, first, best]
 *           default: latest
 *     responses:
 *       200:
 *         description: Class overview metrics.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Overview'
 *       400:
 *         description: Invalid classId, quizId, or groupBy parameter.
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
 *         description: Only the owning teacher can view class insights.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Profile, active class, or active quiz not found.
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
router.get('/:classId/overview', insightsController.getClassOverview);

/**
 * @swagger
 * /insights/{classId}/heatmap:
 *   get:
 *     summary: Aggregate students by topics/concepts mastery grid (owning teacher only)
 *     description: >
 *       Returns per-student cells with `attempts`, `correct`, `pending`, `accuracy`, and `level`.
 *       Rate limiter: global `generalLimiter` only.
 *     tags: [Insights]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: classId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: quizId
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: groupBy
 *         schema:
 *           type: string
 *           enum: [topic, concept]
 *       - in: query
 *         name: attempt
 *         schema:
 *           type: string
 *           enum: [latest, first, best]
 *           default: latest
 *     responses:
 *       200:
 *         description: Heatmap columns, student rows, thresholds, and pending count.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Heatmap'
 *       400:
 *         description: Invalid classId, quizId, or groupBy parameter.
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
 *         description: Only the owning teacher can view class insights.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Profile, active class, or active quiz not found.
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
router.get('/:classId/heatmap', insightsController.getClassHeatmap);

/**
 * @swagger
 * /insights/{classId}/students/{studentId}:
 *   get:
 *     summary: Individual student mastery and answer review drill-down (owning teacher only)
 *     description: >
 *       Returns student summary, topic/concept breakdown, and answer reviews including `teacher_report`
 *       and `concept`. Returns identical 404 for unknown or non-enrolled student IDs.
 *       Rate limiter: global `generalLimiter` only.
 *     tags: [Insights]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: classId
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
 *       - in: query
 *         name: quizId
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: groupBy
 *         schema:
 *           type: string
 *           enum: [topic, concept]
 *       - in: query
 *         name: attempt
 *         schema:
 *           type: string
 *           enum: [latest, first, best]
 *           default: latest
 *     responses:
 *       200:
 *         description: Student summary, topic/concept breakdown, and answer reviews.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/StudentDetail'
 *       400:
 *         description: Invalid UUID or query parameter.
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
 *         description: Only the owning teacher can view class insights.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Student, active class, or active quiz not found.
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
router.get('/:classId/students/:studentId', insightsController.getStudentInsights);

/** @swagger
 * /insights/{classId}/students/{studentId}/profile:
 *   get:
 *     summary: Get a class-scoped student knowledge profile
 *     description: Returns one enrolled student's quiz and diagnostic evidence for the active class, with prerequisite context and recent root gap text for gap concepts.
 *     tags: [Insights]
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: classId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: path
 *         name: studentId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Class-scoped student profile }
 *       400: { description: Invalid UUID }
 *       403: { description: Owning teacher required }
 *       404: { description: Class or enrolled student not found }
 */
router.get('/:classId/students/:studentId/profile', profileController.getClassStudentProfile);

/** @swagger
 * /insights/{classId}/students/{studentId}/trajectory:
 *   get:
 *     summary: Get a class-scoped student trajectory (owning teacher only)
 *     description: Quiz and class-origin diagnostic evidence only; practice is excluded. quizId filters origin quiz evidence and diagnostics. attempt accepts all, latest, first, or best and applies to quiz evidence; diagnostic evidence is unchanged.
 *     tags: [Insights]
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: classId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: path
 *         name: studentId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: conceptId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: quizId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: attempt
 *         schema: { type: string, enum: [all, latest, first, best] }
 *     responses:
 *       200: { description: Student trajectory }
 *       403: { description: Owning teacher required }
 *       404: { description: Class or enrolled student not found }
 */
router.get('/:classId/students/:studentId/trajectory', insightsController.getStudentTrajectory);

/** @swagger
 * /insights/{classId}/trajectory:
 *   get:
 *     summary: Get weekly class trajectories and gap outcomes
 *     description: Quiz and class-origin diagnostic evidence only; practice is excluded. since is days (default 30). quizId filters quiz and diagnostic evidence; attempt filters quiz evidence only. groupBy is accepted for parity; trajectories are always concept based.
 *     tags: [Insights]
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: classId
 *         required: true
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: groupBy
 *         schema: { type: string, enum: [concept, topic] }
 *       - in: query
 *         name: since
 *         schema: { type: integer, default: 30 }
 *       - in: query
 *         name: quizId
 *         schema: { type: string, format: uuid }
 *       - in: query
 *         name: attempt
 *         schema: { type: string, enum: [all, latest, first, best] }
 *     responses:
 *       200: { description: Class trajectory aggregates }
 *       403: { description: Owning teacher required }
 */
router.get('/:classId/trajectory', insightsController.getClassTrajectory);

/**
 * @swagger
 * /insights/{classId}/topic:
 *   get:
 *     summary: Class-wide drill-down for a single topic or concept (owning teacher only)
 *     description: >
 *       In `concept` mode, `key` must be a concept UUID and the response includes `builds_on`
 *       (prerequisite concept names). Rate limiter: global `generalLimiter` only.
 *     tags: [Insights]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: classId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: key
 *         required: true
 *         schema:
 *           type: string
 *           maxLength: 150
 *       - in: query
 *         name: quizId
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: groupBy
 *         schema:
 *           type: string
 *           enum: [topic, concept]
 *       - in: query
 *         name: attempt
 *         schema:
 *           type: string
 *           enum: [latest, first, best]
 *           default: latest
 *     responses:
 *       200:
 *         description: Topic/concept summary, common root gaps, student breakdown, and question stats.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/TopicDetail'
 *       400:
 *         description: Invalid classId, key, quizId, or groupBy parameter.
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
 *         description: Only the owning teacher can view class insights.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Topic/concept, active class, or active quiz not found.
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
router.get('/:classId/topic', insightsController.getTopicInsights);

/**
 * @swagger
 * /insights/{classId}/report:
 *   get:
 *     summary: Fetch the latest saved class report for this scope without calling AI (owning teacher only)
 *     description: >
 *       Returns the latest persisted `class_summaries` row for `(classId, quizId, groupBy)` with
 *       `stale` and `new_analysed_since`, or `{ report: null }` when none exists. Resolves check-in
 *       names against current enrollments (`full_name: null` for former students).
 *       Rate limiter: global `generalLimiter` only (NOT covered by `reportLimiter`).
 *     tags: [Insights]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: classId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: quizId
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: groupBy
 *         schema:
 *           type: string
 *           enum: [topic, concept]
 *       - in: query
 *         name: attempt
 *         schema:
 *           type: string
 *           enum: [latest, first, best]
 *           default: latest
 *     responses:
 *       200:
 *         description: "Latest saved class report with staleness metadata, or { report: null }."
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Report'
 *       400:
 *         description: Invalid classId, quizId, or groupBy parameter.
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
 *         description: Only the owning teacher can view class insights.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Active class or active quiz not found.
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
 *   post:
 *     summary: Generate and persist ranked class gap report with AI narrative (owning teacher only)
 *     description: >
 *       Calls Gemini via `provider.generateJson` with anonymised inputs (no PII or raw answers),
 *       persists a snapshot in `class_summaries`, and degrades deterministically on AI/parse failure.
 *       Rate limiter: `reportLimiter` (5 req / 10 min / user ID) plus global `generalLimiter`.
 *     tags: [Insights]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: classId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: quizId
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: groupBy
 *         schema:
 *           type: string
 *           enum: [topic, concept]
 *       - in: query
 *         name: attempt
 *         schema:
 *           type: string
 *           enum: [latest, first, best]
 *           default: latest
 *     responses:
 *       200:
 *         description: Generated and persisted class report (or empty-reason response).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Report'
 *       400:
 *         description: Invalid classId, quizId, or groupBy parameter.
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
 *         description: Only the owning teacher can generate class reports.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Active class or active quiz not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       429:
 *         description: Report generation rate limit exceeded (reportLimiter).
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
router.get('/:classId/report', insightsController.getLatestClassReport);
router.post('/:classId/report', reportLimiter, insightsController.generateClassReport);

/**
 * @swagger
 * /insights/{classId}/retry-analysis:
 *   post:
 *     summary: Requeue failed AI analysis jobs for active questions/quizzes in this class (owning teacher only)
 *     description: >
 *       Resets failed `analysis_jobs` for active questions and active quizzes in the class back to `pending`.
 *       Rate limiter: `writeLimiter` (30 req / 15 min / user ID) plus global `generalLimiter`.
 *     tags: [Insights]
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
 *         description: Number of failed analysis jobs requeued.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 requeued:
 *                   type: integer
 *       400:
 *         description: Invalid classId UUID.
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
 *         description: Only the owning teacher can retry analyses for this class.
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
router.post('/:classId/retry-analysis', writeLimiter, insightsController.retryFailedAnalyses);

export default router;
