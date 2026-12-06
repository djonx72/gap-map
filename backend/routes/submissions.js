import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import { aiLimiter } from '../middleware/rateLimiter.js';
import * as submissionController from '../controllers/submissionController.js';

const router = express.Router();

router.use(verifyToken);
// aiLimiter runs AFTER verifyToken so rate limiting is keyed by user ID (not shared school IP).
router.post('/quiz', aiLimiter, submissionController.submitQuiz);
router.get('/status/:classId', submissionController.getStatus);
router.get('/results/:classId', submissionController.getResults);

export default router;
