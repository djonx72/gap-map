import supabaseAdmin from '../lib/supabaseAdmin.js';
import { verifyClassOwnership } from './questionService.js';
import { summariseClassGaps } from '../ai/summariseClassGaps.js';

/**
 * Classifies a student's mastery on a topic into a heatmap severity bucket.
 *  - 'not_attempted': no analysed submissions yet
 *  - 'strong'   (green):  accuracy >= 75%
 *  - 'weak'     (yellow): accuracy >= 40% and < 75%
 *  - 'critical' (red):    accuracy < 40%
 */
function classifySeverity(attemptCount, accuracy) {
  if (!attemptCount || attemptCount === 0 || accuracy === null) {
    return 'not_attempted';
  }
  if (accuracy >= 75) return 'strong';
  if (accuracy >= 40) return 'weak';
  return 'critical';
}

const SEVERITY_ORDER = {
  critical: 0,
  weak: 1,
  strong: 2,
  not_attempted: 3,
};

/**
 * Loads the core datasets needed for class analytics in minimal round trips.
 */
async function loadClassDataset(classId, teacherId) {
  await verifyClassOwnership(classId, teacherId);

  const [classRes, enrollmentsRes, questionsRes] = await Promise.all([
    supabaseAdmin
      .from('classes')
      .select('id, name, subject, class_code')
      .eq('id', classId)
      .single(),
    supabaseAdmin
      .from('class_enrollments')
      .select('student_id, joined_at')
      .eq('class_id', classId),
    supabaseAdmin
      .from('questions')
      .select('id, topic, type, difficulty, content, correct_answer, created_at')
      .eq('class_id', classId)
      .order('created_at', { ascending: true }),
  ]);

  if (classRes.error || !classRes.data) {
    console.error('[analyticsService.loadClassDataset] class DB error:', classRes.error);
    const err = new Error('Failed to load class analytics.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to load class analytics. Please try again.';
    throw err;
  }

  if (enrollmentsRes.error) {
    console.error('[analyticsService.loadClassDataset] enrollments DB error:', enrollmentsRes.error);
    const err = new Error('Failed to load class enrollments.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to load class analytics. Please try again.';
    throw err;
  }

  if (questionsRes.error) {
    console.error('[analyticsService.loadClassDataset] questions DB error:', questionsRes.error);
    const err = new Error('Failed to load class questions.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to load class analytics. Please try again.';
    throw err;
  }

  const classData = classRes.data;
  const enrollments = enrollmentsRes.data || [];
  const questions = questionsRes.data || [];

  const studentIds = enrollments.map(e => e.student_id);
  const questionIds = questions.map(q => q.id);

  // Fetch profiles, submissions, and student_profiles in parallel (only when non-empty)
  const [profilesRes, submissionsRes, studentProfilesRes] = await Promise.all([
    studentIds.length > 0
      ? supabaseAdmin
          .from('profiles')
          .select('id, full_name')
          .in('id', studentIds)
      : Promise.resolve({ data: [], error: null }),
    questionIds.length > 0 && studentIds.length > 0
      ? supabaseAdmin
          .from('submissions')
          .select('id, question_id, student_id, answer_content, submitted_at')
          .in('question_id', questionIds)
          .in('student_id', studentIds)
      : Promise.resolve({ data: [], error: null }),
    studentIds.length > 0
      ? supabaseAdmin
          .from('student_profiles')
          .select('student_id, topic, strength_score, gap_score, attempt_count, updated_at')
          .in('student_id', studentIds)
          .eq('subject', classData.subject)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (profilesRes.error || submissionsRes.error || studentProfilesRes.error) {
    console.error(
      '[analyticsService.loadClassDataset] secondary DB error:',
      profilesRes.error || submissionsRes.error || studentProfilesRes.error
    );
    const err = new Error('Failed to load class analytics.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to load class analytics. Please try again.';
    throw err;
  }

  const profiles = profilesRes.data || [];
  const submissions = submissionsRes.data || [];
  const studentProfiles = studentProfilesRes.data || [];

  let analyses = [];
  if (submissions.length > 0) {
    const submissionIds = submissions.map(s => s.id);
    const { data: analysesData, error: analysesError } = await supabaseAdmin
      .from('ai_analyses')
      .select('submission_id, is_correct, root_gap, explanation, teacher_report, confidence_score, created_at')
      .in('submission_id', submissionIds);

    if (analysesError) {
      console.error('[analyticsService.loadClassDataset] ai_analyses DB error:', analysesError);
      const err = new Error('Failed to load AI analyses.');
      err.statusCode = 500;
      err.publicMessage = 'Failed to load class analytics. Please try again.';
      throw err;
    }
    analyses = analysesData || [];
  }

  return {
    classData,
    enrollments,
    profiles,
    questions,
    submissions,
    analyses,
    studentProfiles,
  };
}

/**
 * GET /analytics/class/:classId
 * Returns overview stats, topic summaries, and the students x topics gap heatmap.
 */
export const getClassAnalytics = async (classId, teacherId) => {
  const {
    classData,
    profiles,
    questions,
    submissions,
    analyses,
    studentProfiles,
  } = await loadClassDataset(classId, teacherId);

  const questionById = new Map(questions.map(q => [q.id, q]));
  const analysisBySubmissionId = new Map(analyses.map(a => [a.submission_id, a]));
  const profileByKey = new Map(
    studentProfiles.map(sp => [`${sp.student_id}::${sp.topic}`, sp])
  );

  // Ordered unique topics from class questions
  const topicList = [];
  const topicQuestionCounts = new Map();
  for (const q of questions) {
    if (!topicQuestionCounts.has(q.topic)) {
      topicList.push(q.topic);
      topicQuestionCounts.set(q.topic, 0);
    }
    topicQuestionCounts.set(q.topic, topicQuestionCounts.get(q.topic) + 1);
  }

  // Group analysed submissions by student_id and topic
  const cellStats = new Map(); // `${studentId}::${topic}` -> { total, correct, rootGaps: Map<gap, count> }
  let totalAnalyzed = 0;
  let totalCorrect = 0;

  for (const sub of submissions) {
    const analysis = analysisBySubmissionId.get(sub.id);
    const question = questionById.get(sub.question_id);
    if (!analysis || !question) continue;

    totalAnalyzed += 1;
    if (analysis.is_correct) totalCorrect += 1;

    const key = `${sub.student_id}::${question.topic}`;
    if (!cellStats.has(key)) {
      cellStats.set(key, { total: 0, correct: 0, rootGaps: new Map() });
    }
    const bucket = cellStats.get(key);
    bucket.total += 1;
    if (analysis.is_correct) {
      bucket.correct += 1;
    } else if (analysis.root_gap) {
      bucket.rootGaps.set(analysis.root_gap, (bucket.rootGaps.get(analysis.root_gap) || 0) + 1);
    }
  }

  const sortedStudents = [...profiles].sort((a, b) =>
    (a.full_name || '').localeCompare(b.full_name || '')
  );

  // Track topic-level aggregates for topic column headers
  const topicAggregates = new Map(
    topicList.map(t => [t, { attempted: 0, struggling: 0, totalCorrect: 0, totalAnswered: 0 }])
  );

  const students = sortedStudents.map(student => {
    let studentAnswered = 0;
    let studentCorrect = 0;
    const cells = {};

    for (const topic of topicList) {
      const key = `${student.id}::${topic}`;
      const bucket = cellStats.get(key);
      const sp = profileByKey.get(key);

      const attemptCount = bucket ? bucket.total : 0;
      const correctCount = bucket ? bucket.correct : 0;
      const accuracy = attemptCount > 0 ? Math.round((correctCount / attemptCount) * 100) : null;
      const status = classifySeverity(attemptCount, accuracy);

      let topRootGap = null;
      if (bucket && bucket.rootGaps.size > 0) {
        topRootGap = [...bucket.rootGaps.entries()].sort((a, b) => b[1] - a[1])[0][0];
      }

      if (attemptCount > 0) {
        studentAnswered += attemptCount;
        studentCorrect += correctCount;

        const agg = topicAggregates.get(topic);
        agg.attempted += 1;
        agg.totalAnswered += attemptCount;
        agg.totalCorrect += correctCount;
        if (status === 'weak' || status === 'critical') {
          agg.struggling += 1;
        }
      }

      cells[topic] = {
        status,
        accuracy,
        attempt_count: attemptCount,
        correct_count: correctCount,
        strength_score: sp ? Number(sp.strength_score) : null,
        gap_score: sp ? Number(sp.gap_score) : null,
        top_root_gap: topRootGap,
      };
    }

    return {
      id: student.id,
      full_name: student.full_name,
      answered_count: studentAnswered,
      correct_count: studentCorrect,
      accuracy: studentAnswered > 0 ? Math.round((studentCorrect / studentAnswered) * 100) : null,
      cells,
    };
  });

  const topics = topicList.map(topic => {
    const agg = topicAggregates.get(topic);
    return {
      topic,
      question_count: topicQuestionCounts.get(topic) || 0,
      attempted_students: agg.attempted,
      struggling_count: agg.struggling,
      average_accuracy:
        agg.totalAnswered > 0 ? Math.round((agg.totalCorrect / agg.totalAnswered) * 100) : null,
    };
  });

  return {
    overview: {
      class_id: classData.id,
      class_name: classData.name,
      subject: classData.subject,
      student_count: sortedStudents.length,
      question_count: questions.length,
      analyzed_submissions: totalAnalyzed,
      average_performance:
        totalAnalyzed > 0 ? Math.round((totalCorrect / totalAnalyzed) * 100) : null,
    },
    topics,
    students,
  };
};

/**
 * GET /analytics/class/:classId/student/:studentId
 * Full diagnostic profile and teacher_reports for a single student in a class.
 */
export const getStudentDrilldown = async (classId, studentId, teacherId) => {
  const {
    classData,
    enrollments,
    profiles,
    questions,
    submissions,
    analyses,
    studentProfiles,
  } = await loadClassDataset(classId, teacherId);

  const isEnrolled = enrollments.some(e => e.student_id === studentId);
  if (!isEnrolled) {
    const err = new Error('Student not enrolled in this class.');
    err.statusCode = 404;
    err.publicMessage = 'Student not found in this class.';
    throw err;
  }

  const studentProfile = profiles.find(p => p.id === studentId);
  const analysisBySubmissionId = new Map(analyses.map(a => [a.submission_id, a]));
  const subByQuestionId = new Map(
    submissions.filter(s => s.student_id === studentId).map(s => [s.question_id, s])
  );
  const spByTopic = new Map(
    studentProfiles.filter(sp => sp.student_id === studentId).map(sp => [sp.topic, sp])
  );

  const topicBuckets = new Map();
  const detailedSubmissions = [];
  let totalCorrect = 0;

  for (const q of questions) {
    if (!topicBuckets.has(q.topic)) {
      topicBuckets.set(q.topic, { total: 0, correct: 0, rootGaps: new Set() });
    }

    const sub = subByQuestionId.get(q.id);
    if (!sub) continue;

    const analysis = analysisBySubmissionId.get(sub.id);
    if (!analysis) continue;

    const bucket = topicBuckets.get(q.topic);
    bucket.total += 1;
    if (analysis.is_correct) {
      bucket.correct += 1;
      totalCorrect += 1;
    } else if (analysis.root_gap) {
      bucket.rootGaps.add(analysis.root_gap);
    }

    detailedSubmissions.push({
      submission_id: sub.id,
      question_id: q.id,
      topic: q.topic,
      type: q.type,
      difficulty: q.difficulty,
      question_text: q.content,
      correct_answer: q.correct_answer,
      student_answer: sub.answer_content,
      submitted_at: sub.submitted_at,
      is_correct: analysis.is_correct,
      root_gap: analysis.root_gap,
      teacher_report: analysis.teacher_report,
      confidence_score:
        analysis.confidence_score !== null && analysis.confidence_score !== undefined
          ? Number(analysis.confidence_score)
          : null,
    });
  }

  const topics = [...topicBuckets.entries()].map(([topic, bucket]) => {
    const accuracy = bucket.total > 0 ? Math.round((bucket.correct / bucket.total) * 100) : null;
    const sp = spByTopic.get(topic);
    return {
      topic,
      attempt_count: bucket.total,
      correct_count: bucket.correct,
      accuracy,
      status: classifySeverity(bucket.total, accuracy),
      strength_score: sp ? Number(sp.strength_score) : null,
      gap_score: sp ? Number(sp.gap_score) : null,
      root_gaps: [...bucket.rootGaps],
    };
  });

  const answered = detailedSubmissions.length;

  return {
    class_name: classData.name,
    subject: classData.subject,
    student: {
      id: studentId,
      full_name: studentProfile?.full_name || 'Unknown Student',
      answered_count: answered,
      correct_count: totalCorrect,
      accuracy: answered > 0 ? Math.round((totalCorrect / answered) * 100) : null,
    },
    topics,
    submissions: detailedSubmissions,
  };
};

/**
 * GET /analytics/class/:classId/topic?topic=...
 * Topic drill-down showing all students ranked from most struggling to strongest.
 */
export const getTopicDrilldown = async (classId, topic, teacherId) => {
  const {
    classData,
    profiles,
    questions,
    submissions,
    analyses,
  } = await loadClassDataset(classId, teacherId);

  const topicQuestions = questions.filter(q => q.topic === topic);
  if (topicQuestions.length === 0) {
    const err = new Error('Topic not found in this class.');
    err.statusCode = 404;
    err.publicMessage = 'Topic not found in this class.';
    throw err;
  }

  const topicQuestionIds = new Set(topicQuestions.map(q => q.id));
  const analysisBySubmissionId = new Map(analyses.map(a => [a.submission_id, a]));

  const byStudent = new Map(
    profiles.map(p => [
      p.id,
      {
        id: p.id,
        full_name: p.full_name,
        attempt_count: 0,
        correct_count: 0,
        root_gaps: [],
        teacher_reports: [],
      },
    ])
  );

  for (const sub of submissions) {
    if (!topicQuestionIds.has(sub.question_id)) continue;
    const analysis = analysisBySubmissionId.get(sub.id);
    const entry = byStudent.get(sub.student_id);
    if (!analysis || !entry) continue;

    entry.attempt_count += 1;
    if (analysis.is_correct) {
      entry.correct_count += 1;
    } else {
      if (analysis.root_gap && !entry.root_gaps.includes(analysis.root_gap)) {
        entry.root_gaps.push(analysis.root_gap);
      }
      if (analysis.teacher_report) {
        entry.teacher_reports.push(analysis.teacher_report);
      }
    }
  }

  const students = [...byStudent.values()]
    .map(entry => {
      const accuracy =
        entry.attempt_count > 0
          ? Math.round((entry.correct_count / entry.attempt_count) * 100)
          : null;
      return {
        ...entry,
        accuracy,
        status: classifySeverity(entry.attempt_count, accuracy),
      };
    })
    .sort((a, b) => {
      const sevDiff = SEVERITY_ORDER[a.status] - SEVERITY_ORDER[b.status];
      if (sevDiff !== 0) return sevDiff;
      return (a.full_name || '').localeCompare(b.full_name || '');
    });

  const strugglingCount = students.filter(
    s => s.status === 'critical' || s.status === 'weak'
  ).length;

  return {
    class_name: classData.name,
    subject: classData.subject,
    topic,
    question_count: topicQuestions.length,
    struggling_count: strugglingCount,
    students,
  };
};

/**
 * POST /analytics/class/:classId/summary
 * Aggregates class root gaps and asks Gemini for the top 3 gaps + teaching actions.
 */
export const generateClassSummaryReport = async (classId, teacherId) => {
  const {
    classData,
    profiles,
    questions,
    submissions,
    analyses,
  } = await loadClassDataset(classId, teacherId);

  const questionById = new Map(questions.map(q => [q.id, q]));
  const analysisBySubmissionId = new Map(analyses.map(a => [a.submission_id, a]));

  let totalAnalyzed = 0;
  let totalCorrect = 0;
  const gapMap = new Map(); // `${topic}::${root_gap}` -> { topic, root_gap, students: Set, sample_reports: [] }

  for (const sub of submissions) {
    const analysis = analysisBySubmissionId.get(sub.id);
    const question = questionById.get(sub.question_id);
    if (!analysis || !question) continue;

    totalAnalyzed += 1;
    if (analysis.is_correct) {
      totalCorrect += 1;
      continue;
    }

    const rootGap = (analysis.root_gap || '').trim();
    if (!rootGap || rootGap === 'No answer submitted' || rootGap.startsWith('Unable to diagnose')) {
      continue;
    }

    const key = `${question.topic}::${rootGap.toLowerCase()}`;
    if (!gapMap.has(key)) {
      gapMap.set(key, {
        topic: question.topic,
        root_gap: rootGap,
        students: new Set(),
        sample_reports: [],
      });
    }
    const record = gapMap.get(key);
    record.students.add(sub.student_id);
    if (analysis.teacher_report && record.sample_reports.length < 3) {
      record.sample_reports.push(analysis.teacher_report);
    }
  }

  const gapRecords = [...gapMap.values()]
    .map(r => ({
      topic: r.topic,
      root_gap: r.root_gap,
      affected_students: r.students.size,
      sample_reports: r.sample_reports,
    }))
    .sort((a, b) => b.affected_students - a.affected_students);

  const averagePerformance =
    totalAnalyzed > 0 ? Math.round((totalCorrect / totalAnalyzed) * 100) : null;

  try {
    const summary = await summariseClassGaps({
      className: classData.name,
      subject: classData.subject,
      totalStudents: profiles.length,
      totalSubmissions: totalAnalyzed,
      averagePerformance,
      gapRecords,
    });

    return {
      generated_at: new Date().toISOString(),
      ...summary,
    };
  } catch (err) {
    console.error('[analyticsService.generateClassSummaryReport] AI error:', err);
    const error = new Error(`Failed to generate class AI summary: ${err.message}`);
    error.statusCode = 502;
    error.publicMessage = 'Could not generate the AI summary right now. Please try again in a moment.';
    throw error;
  }
};
