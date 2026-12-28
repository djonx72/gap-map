import * as profileService from '../services/profileService.js';
import * as conceptService from '../services/conceptService.js';
import * as classService from '../services/classService.js';
import { isValidUUID } from '../validators/classValidators.js';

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

    const classLevel = typeof req.query.class_level === 'string' ? req.query.class_level : null;
    const { subject, concepts } = await conceptService.getConceptsForSubject(rawSubject, {
      classLevel,
      schoolId: profile.school_id,
    });
    return res.status(200).json({ subject, concepts });
  } catch (err) {
    next(err);
  }
};

export const createConcept = async (req, res, next) => {
  try {
    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) return res.status(404).json({ error: 'Profile not found.' });
    if (profile.role !== 'teacher') return res.status(403).json({ error: 'Only teachers can add concepts.' });

    const { class_id: classId, name } = req.body || {};
    if (!isValidUUID(classId) || typeof name !== 'string') {
      return res.status(400).json({ error: 'class_id and name are required.' });
    }
    const cls = await classService.getClassById(classId, req.user.id);
    if (cls.teacher_id !== req.user.id) return res.status(403).json({ error: 'Only the class teacher can add concepts.' });
    if (cls.school_id !== profile.school_id) return res.status(403).json({ error: 'Class school mismatch.' });

    const concept = await conceptService.createSchoolConcept({
      subject: await conceptService.resolveConceptSubject(cls.subject),
      classLevel: cls.class_level,
      schoolId: profile.school_id,
      createdBy: req.user.id,
      name,
    });
    return res.status(201).json({ concept });
  } catch (err) {
    next(err);
  }
};
