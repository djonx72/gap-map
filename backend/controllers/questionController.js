import {
  validateCreateQuestionInput,
  validateUpdateQuestionPatch,
  validateClassIdParam,
  validateGenerateQuestionsInput,
  validateBatchQuestionsInput,
} from '../validators/questionValidators.js';
import { isValidUUID } from '../validators/classValidators.js';
import * as questionService from '../services/questionService.js';
import * as profileService from '../services/profileService.js';

export const createQuestion = async (req, res, next) => {
  try {
    const validation = validateCreateQuestionInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: validation.error });
    }

    const { class_id } = validation.data;
    const newQuestion = await questionService.createQuestion(req.user.id, class_id, validation.data);

    res.status(201).json({ message: 'Question created successfully', question: newQuestion });
  } catch (err) {
    next(err);
  }
};

export const listClassQuestions = async (req, res, next) => {
  try {
    const { classId } = req.params;
    if (!validateClassIdParam(classId)) {
      return res.status(400).json({ error: 'Invalid class ID' });
    }

    const questions = await questionService.getClassQuestions(classId, req.user.id);
    res.status(200).json({ questions });
  } catch (err) {
    next(err);
  }
};

export const getQuizQuestions = async (req, res, next) => {
  try {
    const { classId } = req.params;
    if (!validateClassIdParam(classId)) {
      return res.status(400).json({ error: 'Invalid class ID' });
    }

    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }

    if (profile.role !== 'student') {
      return res.status(403).json({ error: 'Only students can take a quiz.' });
    }

    const questions = await questionService.getQuizQuestions(classId, req.user.id);
    res.status(200).json({ questions });
  } catch (err) {
    next(err);
  }
};

export const updateQuestion = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ error: 'Invalid question ID.' });
    }

    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }
    if (profile.role !== 'teacher') {
      return res.status(403).json({ error: 'Only teachers can edit questions.' });
    }

    const validation = validateUpdateQuestionPatch(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: validation.error });
    }

    const updated = await questionService.updateQuestion(id, req.user.id, validation.data);
    res.status(200).json({ message: 'Question updated successfully', question: updated });
  } catch (err) {
    next(err);
  }
};

export const deleteQuestion = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ error: 'Invalid question ID.' });
    }

    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }
    if (profile.role !== 'teacher') {
      return res.status(403).json({ error: 'Only teachers can delete questions.' });
    }

    const result = await questionService.softDeleteQuestion(id, req.user.id);
    res.status(200).json({ message: 'Question deleted', ...result });
  } catch (err) {
    next(err);
  }
};

export const duplicateQuestion = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ error: 'Invalid question ID.' });
    }

    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }
    if (profile.role !== 'teacher') {
      return res.status(403).json({ error: 'Only teachers can duplicate questions.' });
    }

    const copy = await questionService.duplicateQuestion(id, req.user.id);
    res.status(201).json({ message: 'Question duplicated successfully', question: copy });
  } catch (err) {
    next(err);
  }
};

export const generateQuestions = async (req, res, next) => {
  try {
    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }
    if (profile.role !== 'teacher') {
      return res.status(403).json({ error: 'Only teachers can generate questions.' });
    }

    const validation = validateGenerateQuestionsInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: validation.error });
    }

    const result = await questionService.generateQuestionsForClass(req.user.id, validation.data);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const batchCreateQuestions = async (req, res, next) => {
  try {
    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }
    if (profile.role !== 'teacher') {
      return res.status(403).json({ error: 'Only teachers can save generated questions.' });
    }

    const validation = validateBatchQuestionsInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: validation.error });
    }

    const result = await questionService.batchCreateQuestions(req.user.id, validation.data);
    res.status(201).json({
      message: result.quiz_error
        ? 'Questions saved, but adding them to the quiz failed.'
        : 'Questions saved successfully.',
      ...result,
    });
  } catch (err) {
    next(err);
  }
};
