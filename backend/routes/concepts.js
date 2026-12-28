import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import { writeLimiter } from '../middleware/rateLimiter.js';
import * as conceptController from '../controllers/conceptController.js';

const router = express.Router();

export const ROUTE_MANIFEST = [
  { method: 'get', path: '/' },
  { method: 'post', path: '/' },
];

router.use(verifyToken);

/**
 * @swagger
 * tags:
 *   name: Concepts
 *   description: Read concept maps and add school-scoped concepts
 */

/**
 * @swagger
 * /concepts:
 *   get:
 *     summary: List concepts for a subject, level, and caller's school (teacher or student)
 *     description: >
 *       Resolves known free-text class subjects through `subject_aliases` and returns shared concepts
 *       plus concepts scoped to the caller's school, filtered by optional `class_level`.
 *       Unseeded subjects return their own label and an empty list.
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
 *       - in: query
 *         name: class_level
 *         required: false
 *         schema:
 *           type: string
 *           enum: [primary_1, primary_2, primary_3, primary_4, primary_5, primary_6, jhs_1, jhs_2, jhs_3]
 *     responses:
 *       200:
 *         description: Canonical subject label and ordered concepts available at the requested level.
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

/**
 * @swagger
 * /concepts:
 *   post:
 *     summary: Create a school-scoped concept
 *     description: >
 *       Creates a school-scoped concept for a class owned by the authenticated
 *       teacher. The route is write-rate-limited.
 *     tags: [Concepts]
 *     security:
 *       - BearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [class_id, name]
 *             properties:
 *               class_id:
 *                 type: string
 *                 format: uuid
 *               name:
 *                 type: string
 *     responses:
 *       201:
 *         description: Concept created.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 concept:
 *                   $ref: '#/components/schemas/Concept'
 *       400:
 *         description: Invalid concept input.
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
 *         description: Caller is not an authorized teacher.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Authenticated user profile or class not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       409:
 *         description: A same-name concept already exists for the school and subject.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       429:
 *         description: Write rate limit exceeded.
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
router.post('/', writeLimiter, conceptController.createConcept);

export default router;
