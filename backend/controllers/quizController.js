import {
  isValidUUID,
  validateCreateQuizInput,
  validateUpdateQuizInput,
  validateAddQuizQuestionInput,
} from '../validators/quizValidators.js';
import * as profileService from '../services/profileService.js';
import * as quizService from '../services/quizService.js';

const requireProfileRole = async (userId, allowedRole, forbiddenMessage) => {
  const profile = await profileService.getProfileById(userId);
  if (!profile) {
    const err = new Error('Profile not found.');
    err.statusCode = 404;
    err.publicMessage = 'Profile not found.';
    throw err;
  }
  if (profile.role !== allowedRole) {
    const err = new Error(forbiddenMessage);
    err.statusCode = 403;
    err.publicMessage = forbiddenMessage;
    throw err;
  }
  return profile;
};

export const createQuiz = async (req, res, next) => {
  try {
    await requireProfileRole(req.user.id, 'teacher', 'Only teachers can create quizzes.');

    const validation = validateCreateQuizInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: validation.error });
    }

    const { class_id, title, due_at } = validation.data;
    const quiz = await quizService.createQuiz(req.user.id, class_id, title, due_at, validation.data);

    res.status(201).json({ message: 'Quiz created successfully', quiz });
  } catch (err) {
    next(err);
  }
};

export const listQuizzes = async (req, res, next) => {
  try {
    const { classId } = req.query;
    if (!isValidUUID(classId)) {
      return res.status(400).json({ error: 'Invalid class ID.' });
    }

    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }

    if (profile.role === 'teacher') {
      const quizzes = await quizService.listQuizzesForTeacher(classId, req.user.id);
      return res.status(200).json({ quizzes });
    }

    if (profile.role === 'student') {
      const quizzes = await quizService.listQuizzesForStudent(classId, req.user.id);
      return res.status(200).json({ quizzes });
    }

    return res.status(403).json({ error: 'Access denied.' });
  } catch (err) {
    next(err);
  }
};

export const getQuiz = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ error: 'Invalid quiz ID.' });
    }

    await requireProfileRole(req.user.id, 'teacher', 'Only teachers can view quiz details.');

    const quiz = await quizService.getQuizForTeacher(id, req.user.id);
    res.status(200).json({ quiz });
  } catch (err) {
    next(err);
  }
};

export const updateQuiz = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ error: 'Invalid quiz ID.' });
    }

    await requireProfileRole(req.user.id, 'teacher', 'Only teachers can update quizzes.');

    const validation = validateUpdateQuizInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: validation.error });
    }

    const quiz = await quizService.updateQuiz(id, req.user.id, validation.data);
    res.status(200).json({ message: 'Quiz updated successfully', quiz });
  } catch (err) {
    next(err);
  }
};

export const addQuestion = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ error: 'Invalid quiz ID.' });
    }

    await requireProfileRole(req.user.id, 'teacher', 'Only teachers can edit quiz questions.');

    const validation = validateAddQuizQuestionInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: validation.error });
    }

    const quizQuestion = await quizService.addQuestionToQuiz(id, req.user.id, validation.data.question_id);
    res.status(201).json({ message: 'Question added to quiz', quiz_question: quizQuestion });
  } catch (err) {
    next(err);
  }
};

export const removeQuestion = async (req, res, next) => {
  try {
    const { id, questionId } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ error: 'Invalid quiz ID.' });
    }
    if (!isValidUUID(questionId)) {
      return res.status(400).json({ error: 'Invalid question ID.' });
    }

    await requireProfileRole(req.user.id, 'teacher', 'Only teachers can edit quiz questions.');

    await quizService.removeQuestionFromQuiz(id, req.user.id, questionId);
    res.status(200).json({ message: 'Question removed from quiz' });
  } catch (err) {
    next(err);
  }
};

export const takeQuiz = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ error: 'Invalid quiz ID.' });
    }

    await requireProfileRole(req.user.id, 'student', 'Only students can take a quiz.');

    const payload = await quizService.getQuizForTaking(id, req.user.id);
    res.status(200).json(payload);
  } catch (err) {
    next(err);
  }
};

export const deleteQuiz = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ error: 'Invalid quiz ID.' });
    }

    await requireProfileRole(req.user.id, 'teacher', 'Only teachers can delete quizzes.');

    await quizService.softDeleteQuiz(id, req.user.id);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
};
