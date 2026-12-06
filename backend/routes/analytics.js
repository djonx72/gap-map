import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import { aiLimiter } from '../middleware/rateLimiter.js';
import * as analyticsController from '../controllers/analyticsController.js';

const router = express.Router();

router.use(verifyToken);

router.get('/class/:classId', analyticsController.getClassAnalytics);
router.get('/class/:classId/student/:studentId', analyticsController.getStudentDrilldown);
router.get('/class/:classId/topic', analyticsController.getTopicDrilldown);
router.post('/class/:classId/summary', aiLimiter, analyticsController.generateClassSummary);

export default router;
