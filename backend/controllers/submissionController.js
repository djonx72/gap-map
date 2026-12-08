import { validateQuizSubmission } from '../validators/submissionValidators.js';
import { isValidUUID } from '../validators/classValidators.js';
import * as profileService from '../services/profileService.js';
import * as submissionService from '../services/submissionService.js';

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

    const { quiz_id, answers } = validation.data;
    const { afterResponse, ...summary } = await submissionService.processQuizSubmission(
      req.user.id,
      quiz_id,
      answers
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

    const result = await submissionService.getSubmissionStatus(quizId, req.user.id);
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

    const results = await submissionService.getStudentQuizResults(quizId, req.user.id);
    res.status(200).json({ results });
  } catch (err) {
    next(err);
  }
};
