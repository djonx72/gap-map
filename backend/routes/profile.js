import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import * as profileController from '../controllers/profileController.js';

const router = express.Router();
export const ROUTE_MANIFEST = [{ method: 'get', path: '/me' }];
router.use(verifyToken);

/** @swagger
 * /profile/me:
 *   get:
 *     summary: Get the signed-in student's knowledge profile
 *     tags: [Profile]
 *     security: [{ BearerAuth: [] }]
 *     responses:
 *       200: { description: Student profile grouped by subject }
 *       401: { description: Missing or invalid Bearer token }
 *       403: { description: Student role required }
 */
router.get('/me', profileController.getMyProfile);
export default router;
