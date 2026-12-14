import express from 'express';
import { verifyToken } from '../middleware/verifyToken.js';
import { writeLimiter } from '../middleware/rateLimiter.js';
import * as classController from '../controllers/classController.js';

const router = express.Router();

router.use(verifyToken);

/**
 * @swagger
 * tags:
 *   name: Classes
 *   description: Class creation, enrolment, and school class browsing
 */

/**
 * @swagger
 * /classes/join:
 *   post:
 *     summary: Enrol a student in a class using a 6-character class code
 *     tags: [Classes]
 *     security:
 *       - BearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [class_code]
 *             properties:
 *               class_code:
 *                 type: string
 *                 example: "ABC234"
 *     responses:
 *       201:
 *         description: Student enrolled in the class.
 *       400:
 *         description: Invalid class code format.
 *       403:
 *         description: Only students can join classes.
 *       404:
 *         description: Class code not found in the student's school.
 *       409:
 *         description: Student is already enrolled in this class.
 */
router.post('/join', writeLimiter, classController.joinClass);

/**
 * @swagger
 * /classes:
 *   post:
 *     summary: Create a new class (teacher only)
 *     tags: [Classes]
 *     security:
 *       - BearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, subject]
 *             properties:
 *               name:
 *                 type: string
 *                 example: "JHS 2A Mathematics"
 *               subject:
 *                 type: string
 *                 example: "Mathematics"
 *     responses:
 *       201:
 *         description: Class created successfully.
 *       400:
 *         description: Missing or invalid fields.
 *       403:
 *         description: Only teachers can create classes.
 */
router.post('/', writeLimiter, classController.createClass);

/**
 * @swagger
 * /classes/school:
 *   get:
 *     summary: Browse all classes in the student's school (without class codes)
 *     tags: [Classes]
 *     security:
 *       - BearerAuth: []
 *     responses:
 *       200:
 *         description: List of classes in the student's school with enrolment status.
 *       403:
 *         description: Only students can browse school classes.
 */
router.get('/school', classController.browseSchoolClasses);

/**
 * @swagger
 * /classes:
 *   get:
 *     summary: List classes owned by the authenticated teacher
 *     tags: [Classes]
 *     security:
 *       - BearerAuth: []
 *     responses:
 *       200:
 *         description: Array of classes owned by the teacher.
 *       403:
 *         description: Only teachers can list classes.
 */
router.get('/', classController.listClasses);

/**
 * @swagger
 * /classes/{id}:
 *   get:
 *     summary: Get class details (owning teacher or enrolled student)
 *     tags: [Classes]
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Class object (class_code omitted for students).
 *       400:
 *         description: Invalid class ID.
 *       404:
 *         description: Class not found or student not enrolled.
 */
router.get('/:id', classController.getClass);
router.patch('/:id', writeLimiter, classController.updateClass);
router.delete('/:id', writeLimiter, classController.deleteClass);
router.delete('/:id/students/:studentId', writeLimiter, classController.removeStudent);

export default router;
