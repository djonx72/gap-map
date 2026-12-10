import * as profileService from '../services/profileService.js';
import * as conceptService from '../services/conceptService.js';

const MAX_SUBJECT_LENGTH = 100;
const ALLOWED_ROLES = new Set(['teacher', 'student']);

export const listConcepts = async (req, res, next) => {
  try {
    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }
    if (!ALLOWED_ROLES.has(profile.role)) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const rawSubject = req.query.subject;
    if (typeof rawSubject !== 'string' || rawSubject.trim().length === 0) {
      return res.status(400).json({ error: 'Query parameter "subject" is required.' });
    }

    if (rawSubject.length > MAX_SUBJECT_LENGTH) {
      return res.status(400).json({
        error: `Query parameter "subject" must be ${MAX_SUBJECT_LENGTH} characters or fewer.`,
      });
    }

    const { subject, concepts } = await conceptService.getConceptsForSubject(rawSubject);
    return res.status(200).json({ subject, concepts });
  } catch (err) {
    next(err);
  }
};
