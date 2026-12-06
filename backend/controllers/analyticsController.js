import { isValidUUID } from '../validators/classValidators.js';
import * as profileService from '../services/profileService.js';
import * as analyticsService from '../services/analyticsService.js';

async function requireTeacher(req, res) {
  const profile = await profileService.getProfileById(req.user.id);
  if (!profile) {
    res.status(404).json({ error: 'Profile not found.' });
    return false;
  }
  if (profile.role !== 'teacher') {
    res.status(403).json({ error: 'Only teachers can view class diagnostics.' });
    return false;
  }
  return true;
}

export const getClassAnalytics = async (req, res, next) => {
  try {
    const { classId } = req.params;
    if (!isValidUUID(classId)) {
      return res.status(400).json({ error: 'Invalid class ID.' });
    }

    if (!(await requireTeacher(req, res))) return;

    const data = await analyticsService.getClassAnalytics(classId, req.user.id);
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
};

export const getStudentDrilldown = async (req, res, next) => {
  try {
    const { classId, studentId } = req.params;
    if (!isValidUUID(classId) || !isValidUUID(studentId)) {
      return res.status(400).json({ error: 'Invalid class ID or student ID.' });
    }

    if (!(await requireTeacher(req, res))) return;

    const data = await analyticsService.getStudentDrilldown(classId, studentId, req.user.id);
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
};

export const getTopicDrilldown = async (req, res, next) => {
  try {
    const { classId } = req.params;
    const topic = typeof req.query.topic === 'string' ? req.query.topic.trim() : '';

    if (!isValidUUID(classId)) {
      return res.status(400).json({ error: 'Invalid class ID.' });
    }
    if (!topic || topic.length > 150) {
      return res.status(400).json({ error: 'A valid topic query parameter is required.' });
    }

    if (!(await requireTeacher(req, res))) return;

    const data = await analyticsService.getTopicDrilldown(classId, topic, req.user.id);
    res.status(200).json(data);
  } catch (err) {
    next(err);
  }
};

export const generateClassSummary = async (req, res, next) => {
  try {
    const { classId } = req.params;
    if (!isValidUUID(classId)) {
      return res.status(400).json({ error: 'Invalid class ID.' });
    }

    if (!(await requireTeacher(req, res))) return;

    const summary = await analyticsService.generateClassSummaryReport(classId, req.user.id);
    res.status(200).json({ summary });
  } catch (err) {
    next(err);
  }
};
