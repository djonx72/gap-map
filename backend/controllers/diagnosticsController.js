// backend/controllers/diagnosticsController.js
import { isValidUUID } from '../validators/classValidators.js';
import * as profileService from '../services/profileService.js';
import * as diagnosticService from '../services/diagnostics/diagnosticService.js';

async function requireStudent(req, res) {
  const profile = await profileService.getProfileById(req.user.id);
  if (!profile) {
    res.status(404).json({ error: 'Profile not found.' });
    return false;
  }
  if (profile.role !== 'student') {
    res.status(403).json({ error: 'Only students can use diagnostic follow-ups.' });
    return false;
  }
  return true;
}

export async function getAvailable(req, res, next) {
  try {
    if (!(await requireStudent(req, res))) return;
    const quizId = typeof req.query.quizId === 'string' ? req.query.quizId.trim() : '';
    if (!isValidUUID(quizId)) {
      return res.status(400).json({ error: 'Valid quizId query parameter is required.' });
    }
    const result = await diagnosticService.getAvailableDiagnostics(req.user.id, quizId);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function start(req, res, next) {
  try {
    if (!(await requireStudent(req, res))) return;
    const { quiz_id, concept_id } = req.body || {};
    if (typeof quiz_id !== 'string' || !isValidUUID(quiz_id.trim())) {
      return res.status(400).json({ error: 'Valid quiz_id is required.' });
    }
    if (typeof concept_id !== 'string' || !isValidUUID(concept_id.trim())) {
      return res.status(400).json({ error: 'Valid concept_id is required.' });
    }
    const result = await diagnosticService.startDiagnostic(req.user.id, {
      quiz_id: quiz_id.trim(),
      concept_id: concept_id.trim(),
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function answer(req, res, next) {
  try {
    if (!(await requireStudent(req, res))) return;
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ error: 'Invalid diagnostic session ID.' });
    }
    const { step_order, answer: studentAnswer } = req.body || {};
    if (!Number.isInteger(step_order) || step_order < 1) {
      return res.status(400).json({ error: 'step_order must be a positive integer.' });
    }
    if (typeof studentAnswer !== 'string' || studentAnswer.trim().length === 0) {
      return res.status(400).json({ error: 'answer is required.' });
    }
    const result = await diagnosticService.answerDiagnostic(req.user.id, id, {
      step_order,
      answer: studentAnswer,
    });
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function getById(req, res, next) {
  try {
    if (!(await requireStudent(req, res))) return;
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ error: 'Invalid diagnostic session ID.' });
    }
    const result = await diagnosticService.getDiagnostic(req.user.id, id);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}
