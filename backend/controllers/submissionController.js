import { validateQuizSubmission } from '../validators/submissionValidators.js';
import { isValidUUID } from '../validators/classValidators.js';
import * as profileService from '../services/profileService.js';
import * as submissionService from '../services/submissionService.js';

function parseAttempt(value) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !/^(?:[1-9]|10)$/.test(value)) return null;
  return Number(value);
}

export const submitQuiz = async (req, res, next) => {
  try {
    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }

    if (profile.role !== 'student') {
      return res.status(403).json({ error: 'Only students can submit quiz answers.' });
    }

    const validation = validateQuizSubmission(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: validation.error });
    }

    const { quiz_id, answers, attempt_number } = validation.data;
    const { afterResponse, ...summary } = await submissionService.processQuizSubmission(
      req.user.id,
      quiz_id,
      answers,
      attempt_number
    );

    res.status(202).json(summary);

    if (typeof afterResponse === 'function') {
      Promise.resolve()
        .then(() => afterResponse())
        .catch(() => {
          console.error(
            `[submissionController.submitQuiz] afterResponse failed for quiz_id=${quiz_id} (total=${summary.total}, pending=${summary.pending})`
          );
        });
    }
  } catch (err) {
    next(err);
  }
};

export const getStatus = async (req, res, next) => {
  try {
    const { quizId } = req.params;
    if (!isValidUUID(quizId)) {
      return res.status(400).json({ error: 'Invalid quiz ID' });
    }

    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }

    if (profile.role !== 'student') {
      return res.status(403).json({ error: 'Only students can check quiz status.' });
    }

    const attempt = parseAttempt(req.query.attempt);
    if (attempt === null) return res.status(400).json({ error: 'Invalid attempt number.' });
    const result = await submissionService.getSubmissionStatus(quizId, req.user.id, attempt);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const getResults = async (req, res, next) => {
  try {
    const { quizId } = req.params;
    if (!isValidUUID(quizId)) {
      return res.status(400).json({ error: 'Invalid quiz ID' });
    }

    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }

    if (profile.role !== 'student') {
      return res.status(403).json({ error: 'Only students can view their quiz results.' });
    }

    const attempt = parseAttempt(req.query.attempt);
    if (attempt === null) return res.status(400).json({ error: 'Invalid attempt number.' });
    const result = await submissionService.getStudentQuizResults(quizId, req.user.id, attempt, true);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const getAttempts = async (req, res, next) => {
  try {
    const { quizId } = req.params;
    if (!isValidUUID(quizId)) return res.status(400).json({ error: 'Invalid quiz ID' });
    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) return res.status(404).json({ error: 'Profile not found.' });
    if (profile.role !== 'student') return res.status(403).json({ error: 'Only students can view quiz attempts.' });
    const attempts = await submissionService.getStudentQuizAttempts(quizId, req.user.id);
    res.status(200).json({ attempts });
  } catch (err) {
    next(err);
  }
};
