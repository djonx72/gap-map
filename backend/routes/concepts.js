import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import * as conceptController from '../controllers/conceptController.js';

const router = express.Router();

export const ROUTE_MANIFEST = [
  { method: 'get', path: '/' },
];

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
 *     summary: List concepts for a subject resolved via subject aliases (teacher or student)
 *     description: >
 *       Resolves free-text class subjects through `subject_aliases` (cached in memory for 5 minutes)
 *       and returns concepts ordered by parent then name. Unknown subjects return HTTP 200 with
 *       `subject: null` and `concepts: []`.
 *       Rate limiter: global `generalLimiter` only.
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
 *         example: Maths
 *     responses:
 *       200:
 *         description: Resolved subject (or null if unknown) and ordered concept list.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 subject:
 *                   type: string
 *                   nullable: true
 *                 concepts:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Concept'
 *       400:
 *         description: Missing, blank, or >100-char subject query parameter.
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
 *         description: Caller role is not teacher or student.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Authenticated user profile not found.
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
router.get('/', conceptController.listConcepts);

export default router;
