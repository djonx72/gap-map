import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import { reportLimiter } from '../middleware/rateLimiter.js';
import * as insightsController from '../controllers/insightsController.js';

const router = express.Router();

router.use(verifyToken);

router.get('/:classId/overview', insightsController.getClassOverview);
router.get('/:classId/heatmap', insightsController.getClassHeatmap);
router.get('/:classId/students/:studentId', insightsController.getStudentInsights);
router.get('/:classId/topic', insightsController.getTopicInsights);
router.post('/:classId/report', reportLimiter, insightsController.generateClassReport);

export default router;
