import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import * as profileController from '../controllers/profileController.js';

const router = express.Router();
export const ROUTE_MANIFEST = [{ method: 'get', path: '/me' }, { method: 'get', path: '/me/trajectory' }];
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
/** @swagger
 * /profile/me/trajectory:
 *   get:
 *     summary: Get the signed-in student's evidence trajectory
 *     tags: [Profile]
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: conceptId
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Session measurements with confidence and gap summary }
 *       400: { description: Invalid conceptId }
 *       403: { description: Student role required }
 */
router.get('/me/trajectory', profileController.getMyTrajectory);
export default router;
