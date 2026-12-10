import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import * as conceptController from '../controllers/conceptController.js';

const router = express.Router();

router.use(verifyToken);

/**
 * @swagger
 * tags:
 *   name: Concepts
 *   description: Read-only access to the controlled concept graph
 */

/**
 * @swagger
 * /concepts:
 *   get:
 *     summary: List concepts for a subject (resolved via subject aliases)
 *     tags: [Concepts]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: query
 *         name: subject
 *         required: true
 *         schema:
 *           type: string
 *           maxLength: 100
 *         example: "Maths"
 *     responses:
 *       200:
 *         description: Resolved subject (or null if unknown) and ordered concept list.
 *       400:
 *         description: Missing or invalid subject query parameter.
 *       401:
 *         description: Missing or invalid bearer token.
 *       403:
 *         description: Role not permitted.
 *       404:
 *         description: Authenticated user profile not found.
 */
router.get('/', conceptController.listConcepts);

export default router;
