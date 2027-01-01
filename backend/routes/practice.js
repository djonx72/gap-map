import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import { practiceLimiter } from '../middleware/rateLimiter.js';
import * as c from '../controllers/practiceController.js';
const router=express.Router();
export const ROUTE_MANIFEST=[{method:'get',path:'/recommendations'},{method:'post',path:'/start'},{method:'get',path:'/:id'},{method:'post',path:'/:id/hint'},{method:'post',path:'/:id/answer'},{method:'post',path:'/items/:itemId/report'}];
router.use(verifyToken);

/**
 * @swagger
 * tags:
 *   name: Practice
 *   description: Targeted student practice sessions and item reporting
 */

/**
 * @swagger
 * /practice/recommendations:
 *   get:
 *     summary: List recommended concepts for targeted practice
 *     description: Returns ranked practice recommendations for the authenticated student. Never returns `correct_answer`, `explanation`, or `teacher_report`.
 *     tags: [Practice]
 *     security: [{ BearerAuth: [] }]
 *     responses:
 *       200: { description: Practice recommendations }
 *       401: { description: Missing or invalid Bearer token }
 *       403: { description: Student role required }
 */
router.get('/recommendations',c.recommendations);

/**
 * @swagger
 * /practice/start:
 *   post:
 *     summary: Start or resume a targeted practice session
 *     description: Creates or resumes a practice session for the requested concept and returns the first student-safe item. Never returns `correct_answer`, `explanation`, or `teacher_report`.
 *     tags: [Practice]
 *     security: [{ BearerAuth: [] }]
 *     responses:
 *       200: { description: Practice session state }
 *       400: { description: Invalid concept or request }
 *       401: { description: Missing or invalid Bearer token }
 *       403: { description: Student role required }
 */
router.post('/start',c.start);

/**
 * @swagger
 * /practice/items/{itemId}/report:
 *   post:
 *     summary: Report an issue with a practice item
 *     description: Records a student report against a concept item for review. Never returns `correct_answer`, `explanation`, or `teacher_report`.
 *     tags: [Practice]
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: itemId
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Report recorded }
 *       400: { description: Invalid itemId or payload }
 *       401: { description: Missing or invalid Bearer token }
 *       403: { description: Student role required }
 */
router.post('/items/:itemId/report',c.report);

/**
 * @swagger
 * /practice/{id}:
 *   get:
 *     summary: Resume a practice session
 *     description: Returns the current item or finished summary for the authenticated student's practice session. Never returns `correct_answer`, `explanation`, or `teacher_report`.
 *     tags: [Practice]
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Practice session state }
 *       401: { description: Missing or invalid Bearer token }
 *       403: { description: Student role required }
 *       404: { description: Practice session not found }
 */
router.get('/:id',c.resume);

/**
 * @swagger
 * /practice/{id}/hint:
 *   post:
 *     summary: Request a hint for the current practice item
 *     description: Returns a hint for the active step and records that a hint was used. Never returns `correct_answer`, `explanation`, or `teacher_report`.
 *     tags: [Practice]
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Hint text }
 *       401: { description: Missing or invalid Bearer token }
 *       403: { description: Student role required }
 *       404: { description: Practice session not found }
 */
router.post('/:id/hint',c.hint);

/**
 * @swagger
 * /practice/{id}/answer:
 *   post:
 *     summary: Submit an answer to the current practice item
 *     description: >
 *       Evaluates the student's answer for the current step and advances the session.
 *       Rate limiter: `practiceLimiter`. Never returns `correct_answer`, `explanation`, or `teacher_report`.
 *     tags: [Practice]
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: Feedback and next step or session summary }
 *       400: { description: Invalid session ID or payload }
 *       401: { description: Missing or invalid Bearer token }
 *       403: { description: Student role required }
 *       404: { description: Practice session not found }
 *       429: { description: Practice answer rate limit exceeded }
 */
router.post('/:id/answer',practiceLimiter,c.answer);
export default router;
