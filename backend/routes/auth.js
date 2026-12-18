import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import { authLimiter } from '../middleware/rateLimiter.js';
import * as authController from '../controllers/authController.js';

const router = express.Router();

export const ROUTE_MANIFEST = [
  { method: 'post', path: '/create-profile' },
];

/**
 * @swagger
 * tags:
 *   name: Auth
 *   description: Authentication and profile management endpoints
 */

/**
 * @swagger
 * /auth/create-profile:
 *   post:
 *     summary: Create a user profile after Supabase sign-up (authenticated user, teacher or student)
 *     description: >
 *       Called immediately after `supabase.auth.signUp()` succeeds on the client.
 *       Requires a valid Supabase Bearer token whose subject matches `id`.
 *       Validates `school_code` against active schools and creates the row in `profiles`.
 *       Rate limiter: `authLimiter` (15 req / 15 min / user ID) plus global `generalLimiter`.
 *     tags: [Auth]
 *     security:
 *       - BearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [id, full_name, role, school_code]
 *             properties:
 *               id:
 *                 type: string
 *                 format: uuid
 *                 description: Supabase auth user ID (must match the Bearer token subject).
 *               full_name:
 *                 type: string
 *                 example: Ms. Amara Osei
 *               role:
 *                 type: string
 *                 enum: [teacher, student]
 *               school_code:
 *                 type: string
 *                 description: Active school code required for both roles.
 *                 example: WEST-1A
 *     responses:
 *       201:
 *         description: Profile created successfully.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessMessage'
 *       400:
 *         description: Missing or invalid fields in the request body.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Missing, invalid, or expired Bearer token.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       403:
 *         description: Token subject does not match the supplied id.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: School code not found or inactive.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       409:
 *         description: Profile already exists for this user.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       429:
 *         description: Auth rate limit exceeded (authLimiter).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       500:
 *         description: Unexpected server or database error.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.post('/create-profile', verifyToken, authLimiter, authController.createProfile);

export default router;
