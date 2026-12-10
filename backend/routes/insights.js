import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import { reportLimiter, writeLimiter } from '../middleware/rateLimiter.js';
import * as insightsController from '../controllers/insightsController.js';

const router = express.Router();

router.use(verifyToken);

/**
 * @swagger
 * tags:
 *   name: Insights
 *   description: Teacher-only class mastery analytics, drill-downs, and AI gap reports
 */

/**
 * @swagger
 * /insights/{classId}/roster:
 *   get:
 *     summary: Student roster with per-quiz completion and overdue status (owning teacher only)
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
 *       403:
 *         description: Only the owning teacher can view class insights.
 */
router.get('/:classId/roster', insightsController.getClassRoster);

/**
 * @swagger
 * /insights/{classId}/dashboard:
 *   get:
 *     summary: Fetch class overview and topic mastery heatmap in a single dataset load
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
 *         description: Combined { overview, heatmap } payload.
 *       403:
 *         description: Only the owning teacher can view class insights.
 */
router.get('/:classId/dashboard', insightsController.getClassDashboard);

/**
 * @swagger
 * /insights/{classId}/overview:
 *   get:
 *     summary: High-level class mastery metrics (owning teacher only)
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
 *         description: Class overview metrics.
 */
router.get('/:classId/overview', insightsController.getClassOverview);

/**
 * @swagger
 * /insights/{classId}/heatmap:
 *   get:
 *     summary: Aggregate students × topics mastery grid (owning teacher only)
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
 *         description: Heatmap topics, students, thresholds, and pending count.
 */
router.get('/:classId/heatmap', insightsController.getClassHeatmap);

/**
 * @swagger
 * /insights/{classId}/students/{studentId}:
 *   get:
 *     summary: Individual student mastery and answer review drill-down (owning teacher only)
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
 *     responses:
 *       200:
 *         description: Student summary, topic breakdown, and answer reviews.
 *       404:
 *         description: Student not found in this class.
 */
router.get('/:classId/students/:studentId', insightsController.getStudentInsights);

/**
 * @swagger
 * /insights/{classId}/topic:
 *   get:
 *     summary: Class-wide drill-down for a single topic (owning teacher only)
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
 *     responses:
 *       200:
 *         description: Topic summary, common root gaps, student list, and question performance.
 *       404:
 *         description: Topic not found in this class.
 */
router.get('/:classId/topic', insightsController.getTopicInsights);

/**
 * @swagger
 * /insights/{classId}/report:
 *   get:
 *     summary: Fetch latest saved class report for this scope (no AI call, owning teacher only)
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
 *     responses:
 *       200:
 *         description: "Latest saved class report with staleness metadata, or { report: null }."
 *       403:
 *         description: Only the owning teacher can view class insights.
 *   post:
 *     summary: Generate and save ranked top-3 class gap report with AI narrative (deterministic fallback on AI error)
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
 *         description: Generated and saved class report.
 *       429:
 *         description: Report generation rate limit exceeded.
 */
router.get('/:classId/report', insightsController.getLatestClassReport);
router.post('/:classId/report', reportLimiter, insightsController.generateClassReport);

/**
 * @swagger
 * /insights/{classId}/retry-analysis:
 *   post:
 *     summary: Requeue any failed AI analysis jobs in this class (owning teacher only)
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
 *       403:
 *         description: Only the owning teacher can retry analyses for this class.
 */
router.post('/:classId/retry-analysis', writeLimiter, insightsController.retryFailedAnalyses);

export default router;
