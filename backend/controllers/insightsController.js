import { isValidUUID } from '../validators/classValidators.js';
import * as profileService from '../services/profileService.js';
import { verifyClassOwnership } from '../services/questionService.js';
import * as insightsService from '../services/insightsService.js';
import * as trajectoryService from '../services/trajectoryService.js';

const VALID_GROUP_BY = new Set(['topic', 'concept']);

export const getStudentTrajectory = async (req, res, next) => {
  try {
    const { classId, studentId } = req.params;
    if (!isValidUUID(classId) || !isValidUUID(studentId)) return res.status(400).json({ error: 'Invalid class ID or student ID.' });
    if (!(await authorizeTeacherClassAccess(req, res, classId))) return;
    const conceptId = req.query.conceptId;
    if (conceptId && !isValidUUID(conceptId)) return res.status(400).json({ error: 'Invalid conceptId.' });
    if (req.query.quizId && !isValidUUID(req.query.quizId)) return res.status(400).json({ error: 'Invalid quizId.' });
    const attemptMode = req.query.attempt || 'all';
    if (!['all', 'latest', 'first', 'best'].includes(attemptMode)) return res.status(400).json({ error: 'attempt must be latest, first, best, or all.' });
    const data = await trajectoryService.getStudentTrajectory(studentId, { classId, conceptId: conceptId || null, teacher: true, quizId: req.query.quizId || null, attemptMode });
    if (!data) return res.status(404).json({ error: 'Student trajectory not found in this class.' });
    return res.status(200).json(data);
  } catch (err) { return next(err); }
};

export const getClassTrajectory = async (req, res, next) => {
  try {
    const { classId } = req.params;
    if (!(await authorizeTeacherClassAccess(req, res, classId))) return;
    const conceptId = req.query.conceptId;
    if (conceptId && !isValidUUID(conceptId)) return res.status(400).json({ error: 'Invalid conceptId.' });
    if (req.query.quizId && !isValidUUID(req.query.quizId)) return res.status(400).json({ error: 'Invalid quizId.' });
    const groupBy = req.query.groupBy || 'concept';
    if (!['concept', 'topic'].includes(groupBy)) return res.status(400).json({ error: 'groupBy must be concept or topic.' });
    const attemptMode = req.query.attempt || 'all';
    if (!['all', 'latest', 'first', 'best'].includes(attemptMode)) return res.status(400).json({ error: 'attempt must be latest, first, best, or all.' });
    const sinceDays = Number(req.query.since ?? 30);
    if (!Number.isFinite(sinceDays) || sinceDays < 0 || sinceDays > 182) return res.status(400).json({ error: 'since must be between 0 and 182 days.' });
    const result = await trajectoryService.getClassTrajectory(classId, { conceptId: conceptId || null, since: new Date(Date.now() - sinceDays * 86400000).toISOString(), quizId: req.query.quizId || null, attemptMode });
    return res.status(200).json(result);
  } catch (err) { return next(err); }
};

/**
 * Parses and validates optional `quizId` and `groupBy` query params.
 * Returns `{ ok: true, quizId, groupBy }` or `{ ok: false, error }`.
 */
function parseInsightQueryOptions(query) {
  let quizId = null;
  if (query.quizId !== undefined && query.quizId !== '') {
    if (typeof query.quizId !== 'string' || !isValidUUID(query.quizId.trim())) {
      return { ok: false, error: 'Invalid quizId query parameter.' };
    }
    quizId = query.quizId.trim();
  }

  let groupBy = 'topic';
  if (query.groupBy !== undefined && query.groupBy !== '') {
    if (typeof query.groupBy !== 'string' || !VALID_GROUP_BY.has(query.groupBy.trim())) {
      return {
        ok: false,
        error: "Invalid groupBy query parameter. Must be 'topic' or 'concept'.",
      };
    }
    groupBy = query.groupBy.trim();
  }

  const attemptMode = query.attempt === undefined || query.attempt === '' ? 'latest' : query.attempt;
  if (!['latest', 'first', 'best'].includes(attemptMode)) {
    return { ok: false, error: 'attempt must be latest, first, or best.' };
  }
  return { ok: true, quizId, groupBy, attemptMode };
}

/**
 * Shared guard enforcing the teacher insights access order:
 *  1. Validate classId UUID (400)
 *  2. Load profile via profileService.getProfileById (404 if missing)
 *  3. Check role === 'teacher' (403 if not)
 *  4. Verify teacher owns the class via verifyClassOwnership (403 if not)
 *
 * Returns true if authorized; otherwise sends the error response and returns false.
 */
async function authorizeTeacherClassAccess(req, res, classId) {
  if (!isValidUUID(classId)) {
    res.status(400).json({ error: 'Invalid class ID.' });
    return false;
  }

  const profile = await profileService.getProfileById(req.user.id);
  if (!profile) {
    res.status(404).json({ error: 'Profile not found.' });
    return false;
  }

  if (profile.role !== 'teacher') {
    res.status(403).json({ error: 'Only teachers can view class insights.' });
    return false;
  }

  await verifyClassOwnership(classId, req.user.id);
  return true;
}

/**
 * GET /insights/:classId/roster
 * Returns enrolled students with per-quiz completion & overdue status (published/closed quizzes only).
 */
export const getClassRoster = async (req, res, next) => {
  try {
    const { classId } = req.params;
    if (!(await authorizeTeacherClassAccess(req, res, classId))) return;

    const roster = await insightsService.getClassRoster(classId);
    return res.status(200).json(roster);
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /insights/:classId/dashboard?quizId=<uuid>&groupBy=topic|concept
 * Returns both overview and heatmap from a single dataset load for the owning teacher.
 */
export const getClassDashboard = async (req, res, next) => {
  try {
    const { classId } = req.params;
    if (!(await authorizeTeacherClassAccess(req, res, classId))) return;

    const opts = parseInsightQueryOptions(req.query);
    if (!opts.ok) return res.status(400).json({ error: opts.error });

    const dashboard = await insightsService.getClassDashboard(classId, opts);
    return res.status(200).json(dashboard);
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /insights/:classId/overview?quizId=<uuid>&groupBy=topic|concept
 * Returns high-level class mastery metrics for the owning teacher.
 */
export const getClassOverview = async (req, res, next) => {
  try {
    const { classId } = req.params;
    if (!(await authorizeTeacherClassAccess(req, res, classId))) return;

    const opts = parseInsightQueryOptions(req.query);
    if (!opts.ok) return res.status(400).json({ error: opts.error });

    const overview = await insightsService.getClassOverview(classId, opts);
    return res.status(200).json(overview);
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /insights/:classId/heatmap?quizId=<uuid>&groupBy=topic|concept
 * Returns the aggregate-only students x topics/concepts mastery grid for the owning teacher.
 */
export const getClassHeatmap = async (req, res, next) => {
  try {
    const { classId } = req.params;
    if (!(await authorizeTeacherClassAccess(req, res, classId))) return;

    const opts = parseInsightQueryOptions(req.query);
    if (!opts.ok) return res.status(400).json({ error: opts.error });

    const heatmap = await insightsService.getClassHeatmap(classId, opts);
    return res.status(200).json(heatmap);
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /insights/:classId/students/:studentId?quizId=<uuid>&groupBy=topic|concept
 * Teacher-only drill-down for one student's performance and answers in this class.
 * Role check runs inside authorizeTeacherClassAccess before any class/student data is loaded.
 */
export const getStudentInsights = async (req, res, next) => {
  try {
    const { classId, studentId } = req.params;
    if (!isValidUUID(classId) || !isValidUUID(studentId)) {
      return res.status(400).json({ error: 'Invalid class ID or student ID.' });
    }

    if (!(await authorizeTeacherClassAccess(req, res, classId))) return;

    const opts = parseInsightQueryOptions(req.query);
    if (!opts.ok) return res.status(400).json({ error: opts.error });

    const detail = await insightsService.getStudentInsights(classId, studentId, opts);
    return res.status(200).json(detail);
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /insights/:classId/topic?key=<topicKey|conceptId>&quizId=<uuid>&groupBy=topic|concept
 * Teacher-only class-wide breakdown for a single topic or concept.
 */
export const getTopicInsights = async (req, res, next) => {
  try {
    const { classId } = req.params;
    if (!isValidUUID(classId)) {
      return res.status(400).json({ error: 'Invalid class ID.' });
    }

    const rawKey = typeof req.query.key === 'string' ? req.query.key.trim() : '';
    if (!rawKey || rawKey.length > 150) {
      return res.status(400).json({ error: 'A valid topic key query parameter is required.' });
    }

    const opts = parseInsightQueryOptions(req.query);
    if (!opts.ok) return res.status(400).json({ error: opts.error });

    if (opts.groupBy === 'concept' && !isValidUUID(rawKey)) {
      return res.status(400).json({ error: 'A valid concept ID key is required when groupBy is concept.' });
    }

    if (!(await authorizeTeacherClassAccess(req, res, classId))) return;

    const detail = await insightsService.getTopicInsights(classId, rawKey, opts);
    return res.status(200).json(detail);
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /insights/:classId/report?quizId=<uuid>&groupBy=topic|concept
 * Teacher-only latest saved class report for this scope (no AI call, not rate-limited by reportLimiter).
 */
export const getLatestClassReport = async (req, res, next) => {
  try {
    const { classId } = req.params;
    if (!(await authorizeTeacherClassAccess(req, res, classId))) return;

    const opts = parseInsightQueryOptions(req.query);
    if (!opts.ok) return res.status(400).json({ error: opts.error });

    const report = await insightsService.getLatestClassReport(classId, opts);
    return res.status(200).json(report);
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /insights/:classId/report?quizId=<uuid>&groupBy=topic|concept
 * Teacher-only ranked class gap report with AI narrative (deterministic fallback on AI failure).
 * Persists a snapshot in `class_summaries`.
 */
export const generateClassReport = async (req, res, next) => {
  try {
    const { classId } = req.params;
    if (!(await authorizeTeacherClassAccess(req, res, classId))) return;

    const opts = parseInsightQueryOptions(req.query);
    if (!opts.ok) return res.status(400).json({ error: opts.error });

    const report = await insightsService.generateClassReport(classId, {
      ...opts,
      generatedBy: req.user.id,
    });
    return res.status(200).json(report);
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /insights/:classId/retry-analysis
 * Teacher-only action to requeue any failed AI analysis jobs for this class.
 */
export const retryFailedAnalyses = async (req, res, next) => {
  try {
    const { classId } = req.params;
    if (!(await authorizeTeacherClassAccess(req, res, classId))) return;

    const result = await insightsService.retryFailedAnalyses(classId);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
};
