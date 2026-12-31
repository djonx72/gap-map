import { isValidUUID } from '../validators/classValidators.js';
import * as profileService from '../services/profileService.js';
import * as knowledgeProfileService from '../services/knowledgeProfileService.js';
import * as trajectoryService from '../services/trajectoryService.js';

export async function getMyProfile(req, res, next) {
  try {
    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) return res.status(404).json({ error: 'Profile not found.' });
    if (profile.role !== 'student') return res.status(403).json({ error: 'Only students can view their knowledge profile.' });
    const result = await knowledgeProfileService.getStudentProfile(req.user.id);
    return res.status(200).json(result);
  } catch (err) { return next(err); }
}

export async function getMyTrajectory(req, res, next) {
  try {
    const profile = await profileService.getProfileById(req.user.id);
    if (!profile) return res.status(404).json({ error: 'Profile not found.' });
    if (profile.role !== 'student') return res.status(403).json({ error: 'Only students can view trajectories.' });
    const conceptId = req.query.conceptId;
    if (conceptId && !isValidUUID(conceptId)) return res.status(400).json({ error: 'Invalid conceptId.' });
    return res.status(200).json(await trajectoryService.getStudentTrajectory(req.user.id, { conceptId: conceptId || null }));
  } catch (err) { return next(err); }
}

export async function getClassStudentProfile(req, res, next) {
  try {
    const { classId, studentId } = req.params;
    if (!isValidUUID(classId) || !isValidUUID(studentId)) return res.status(400).json({ error: 'Invalid class ID or student ID.' });
    const teacher = await profileService.getProfileById(req.user.id);
    if (!teacher) return res.status(404).json({ error: 'Profile not found.' });
    if (teacher.role !== 'teacher') return res.status(403).json({ error: 'Only teachers can view student profiles.' });
    // Same ownership policy as the existing student detail endpoint.
    const { verifyClassOwnership } = await import('../services/questionService.js');
    await verifyClassOwnership(classId, req.user.id);
    const result = await knowledgeProfileService.getClassStudentProfile(classId, studentId);
    if (!result) return res.status(404).json({ error: 'Student profile not found in this class.' });
    return res.status(200).json(result);
  } catch (err) { return next(err); }
}
