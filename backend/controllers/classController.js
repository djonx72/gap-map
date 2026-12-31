import {
  validateCreateClassInput,
  validateUpdateClassInput,
  validateJoinClassInput,
  isValidUUID,
} from '../validators/classValidators.js';
import * as classService from '../services/classService.js';
import * as profileService from '../services/profileService.js';
import * as conceptSuggestionService from '../services/conceptSuggestionService.js';

export const createClass = async (req, res, next) => {
  try {
    const validation = validateCreateClassInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: validation.error });
    }

    const { name, subject, class_level } = validation.data;
    
    const profile = await profileService.getProfileById(req.user.id);
    if (!profile || profile.role !== 'teacher') {
      return res.status(403).json({ error: 'Only teachers can create classes.' });
    }

    const newClass = await classService.createClass(req.user.id, name, subject, class_level, profile.school_id);

    res.status(201).json({ message: 'Class created successfully', class: newClass });
  } catch (err) {
    next(err);
  }
};

export const listClasses = async (req, res, next) => {
  try {
    // Only teachers can list their own classes
    const profile = await profileService.getProfileById(req.user.id);
    if (!profile || profile.role !== 'teacher') {
      return res.status(403).json({ error: 'Only teachers can list classes.' });
    }

    const classes = await classService.getTeacherClasses(req.user.id);
    res.status(200).json({ classes });
  } catch (err) {
    next(err);
  }
};

export const getClass = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ error: 'Invalid class ID' });
    }

    // Verify the user has a valid profile before proceeding
    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }

    const classData = await classService.getClassById(id, req.user.id);
    res.status(200).json({ class: classData });
  } catch (err) {
    next(err);
  }
};

export const joinClass = async (req, res, next) => {
  try {
    const validation = validateJoinClassInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: validation.error });
    }

    const { class_code } = validation.data;

    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }

    if (profile.role !== 'student') {
      return res.status(403).json({ error: 'Only students can join a class.' });
    }

    const foundClass = await classService.findClassByCode(class_code);
    if (!foundClass || foundClass.school_id !== profile.school_id) {
      return res.status(404).json({ error: 'Class code not found. Check with your teacher.' });
    }

    await classService.enrollStudent({ classId: foundClass.id, studentId: req.user.id });

    res.status(201).json({
      message: 'Successfully joined class',
      class: {
        id: foundClass.id,
        name: foundClass.name,
        subject: foundClass.subject
      }
    });
  } catch (err) {
    next(err);
  }
};

export const browseSchoolClasses = async (req, res, next) => {
  try {
    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }

    if (profile.role !== 'student') {
      return res.status(403).json({ error: 'Only students can browse school classes.' });
    }

    if (!profile.school_id) {
      return res.status(404).json({ error: 'You are not linked to a school yet.' });
    }

    const classes = await classService.getSchoolClasses(profile.school_id, req.user.id);

    res.status(200).json({ classes });
  } catch (err) {
    next(err);
  }
};

export const updateClass = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ error: 'Invalid class ID.' });
    }

    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }
    if (profile.role !== 'teacher') {
      return res.status(403).json({ error: 'Only teachers can update classes.' });
    }

    const validation = validateUpdateClassInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ error: validation.error });
    }

    const updated = await classService.updateClass(id, req.user.id, validation.data);
    res.status(200).json({ message: 'Class updated successfully', class: updated });
  } catch (err) {
    next(err);
  }
};

export const deleteClass = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ error: 'Invalid class ID.' });
    }

    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }
    if (profile.role !== 'teacher') {
      return res.status(403).json({ error: 'Only teachers can delete classes.' });
    }

    await classService.softDeleteClass(id, req.user.id);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
};

export const removeStudent = async (req, res, next) => {
  try {
    const { id, studentId } = req.params;
    if (!isValidUUID(id) || !isValidUUID(studentId)) {
      return res.status(400).json({ error: 'Invalid class ID or student ID.' });
    }

    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }
    if (profile.role !== 'teacher') {
      return res.status(403).json({ error: 'Only teachers can remove students from a class.' });
    }

    await classService.removeStudentFromClass(id, studentId, req.user.id);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
};

export const getAnalysisHealth = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ error: 'Invalid class ID.' });
    }

    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }
    if (profile.role !== 'teacher') {
      return res.status(403).json({ error: 'Only teachers can view class analysis health.' });
    }

    const health = await classService.getClassAnalysisHealth(id, req.user.id);
    res.status(200).json(health);
  } catch (err) {
    next(err);
  }
};

export const retryAnalyses = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isValidUUID(id)) {
      return res.status(400).json({ error: 'Invalid class ID.' });
    }

    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }
    if (profile.role !== 'teacher') {
      return res.status(403).json({ error: 'Only teachers can retry class analyses.' });
    }

    const result = await classService.retryClassAnalyses(id, req.user.id);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};

export const listConceptSuggestions = async (req, res, next) => {
  try {
    const { id: classId } = req.params;
    if (!isValidUUID(classId)) return res.status(400).json({ error: 'Invalid class ID.' });
    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) return res.status(404).json({ error: 'Profile not found.' });
    if (profile.role !== 'teacher') return res.status(403).json({ error: 'Only teachers can review concept suggestions.' });
    const suggestions = await conceptSuggestionService.listConceptSuggestions({
      classId,
      teacherId: req.user.id,
      schoolId: profile.school_id,
    });
    return res.status(200).json({ suggestions });
  } catch (err) {
    next(err);
  }
};

export const reviewConceptSuggestion = async (req, res, next) => {
  try {
    const { id: classId } = req.params;
    if (!isValidUUID(classId)) return res.status(400).json({ error: 'Invalid class ID.' });
    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) return res.status(404).json({ error: 'Profile not found.' });
    if (profile.role !== 'teacher') return res.status(403).json({ error: 'Only teachers can review concept suggestions.' });

    const body = req.body || {};
    if (typeof body.suggestion !== 'string' || typeof body.action !== 'string') {
      return res.status(400).json({ error: 'suggestion and action are required.' });
    }
    if (body.tag_questions !== undefined && typeof body.tag_questions !== 'boolean') {
      return res.status(400).json({ error: 'tag_questions must be a boolean.' });
    }
    const result = await conceptSuggestionService.reviewConceptSuggestion({
      classId,
      teacherId: req.user.id,
      schoolId: profile.school_id,
      suggestion: body.suggestion,
      action: body.action,
      name: body.name,
      conceptId: body.concept_id,
      tagQuestions: body.tag_questions === true,
    });
    return res.status(200).json(result);
  } catch (err) {
    next(err);
  }
};
