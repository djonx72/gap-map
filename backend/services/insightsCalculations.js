/**
 * Pure calculation functions for GapMap Teacher Insights.
 * No database imports, no Express req/res objects.
 */

export const INSIGHT_THRESHOLDS = Object.freeze({
  strong: 0.8,
  weak: 0.5,
});

/**
 * Matches the AI-failure fallback root_gap returned by backend/ai/analyseAnswer.js
 * ('Unable to diagnose — AI engine error', confidence_score: 0.00).
 * If that fallback text ever changes in analyseAnswer.js, update this constant here.
 */
export const FALLBACK_ROOT_GAP_PREFIX = 'Unable to diagnose';

/**
 * Normalises a topic string into a canonical key:
 * trims outer whitespace, collapses internal whitespace to a single space, and lowercases.
 *
 * @param {string} topic
 * @returns {string}
 */
export function normaliseTopicKey(topic) {
  if (typeof topic !== 'string') return '';
  return topic.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Determines whether an ai_analyses record is usable for mastery analytics.
 * Returns true only when the analysis exists AND is not the AI-failure fallback
 * (confidence_score === 0 or root_gap starts with FALLBACK_ROOT_GAP_PREFIX).
 *
 * Note: A blank-answer analysis ('No answer submitted', confidence_score: 1.00)
 * IS usable and counts as an incorrect attempt.
 *
 * @param {Object|null|undefined} analysis
 * @returns {boolean}
 */
export function isUsableAnalysis(analysis) {
  if (!analysis || typeof analysis !== 'object') {
    return false;
  }

  const hasConfidence =
    analysis.confidence_score !== null && analysis.confidence_score !== undefined;
  if (hasConfidence && Number(analysis.confidence_score) === 0) {
    return false;
  }

  if (
    typeof analysis.root_gap === 'string' &&
    analysis.root_gap.trim().startsWith(FALLBACK_ROOT_GAP_PREFIX)
  ) {
    return false;
  }

  return true;
}

/**
 * Maps an accuracy ratio (0..1) or null to a mastery level.
 *  - null       → 'none'
 *  - >= strong  → 'strong'
 *  - >= weak    → 'weak'
 *  - otherwise  → 'critical'
 *
 * @param {number|null|undefined} accuracy
 * @returns {'none'|'strong'|'weak'|'critical'}
 */
export function levelFromAccuracy(accuracy) {
  if (accuracy === null || accuracy === undefined || Number.isNaN(accuracy)) {
    return 'none';
  }
  if (accuracy >= INSIGHT_THRESHOLDS.strong) return 'strong';
  if (accuracy >= INSIGHT_THRESHOLDS.weak) return 'weak';
  return 'critical';
}

/**
 * Computes per-student, per-topic-key mastery cells from a normalised class dataset.
 * Counts only usable analyses (`answer.analysed === true`).
 * Topics with no usable attempts get `{ attempts: 0, correct: 0, accuracy: null, level: 'none' }`.
 *
 * @param {Object} dataset
 * @param {Array<{id: string}>} dataset.students
 * @param {Array<{id: string, topic: string, topic_key?: string}>} dataset.questions
 * @param {Array<Object>} dataset.answers
 * @returns {Record<string, Record<string, {attempts: number, correct: number, accuracy: number|null, level: string}>>}
 */
export function computeStudentTopicCells(dataset) {
  const students = dataset?.students || [];
  const questions = dataset?.questions || [];
  const answers = dataset?.answers || [];

  // Collect all canonical topic keys present in the class's questions
  const topicKeys = new Set();
  for (const q of questions) {
    const key = q.topic_key ?? normaliseTopicKey(q.topic);
    if (key) topicKeys.add(key);
  }

  // Initialise empty cells for every enrolled student x topic
  const cellsByStudent = {};
  const studentIdSet = new Set();
  for (const student of students) {
    studentIdSet.add(student.id);
    const studentCells = {};
    for (const key of topicKeys) {
      studentCells[key] = { attempts: 0, correct: 0, accuracy: null, level: 'none' };
    }
    cellsByStudent[student.id] = studentCells;
  }

  // Accumulate usable analysed answers
  for (const ans of answers) {
    if (!ans.analysed) continue;
    if (!studentIdSet.has(ans.student_id)) continue;

    const key = ans.topic_key ?? normaliseTopicKey(ans.topic);
    if (!key) continue;

    const studentCells = cellsByStudent[ans.student_id];
    if (!studentCells[key]) {
      studentCells[key] = { attempts: 0, correct: 0, accuracy: null, level: 'none' };
    }

    studentCells[key].attempts += 1;
    if (ans.is_correct === true) {
      studentCells[key].correct += 1;
    }
  }

  // Finalise accuracy and mastery level for every cell
  for (const studentId of Object.keys(cellsByStudent)) {
    const studentCells = cellsByStudent[studentId];
    for (const key of Object.keys(studentCells)) {
      const cell = studentCells[key];
      if (cell.attempts > 0) {
        cell.accuracy = cell.correct / cell.attempts;
        cell.level = levelFromAccuracy(cell.accuracy);
      } else {
        cell.accuracy = null;
        cell.level = 'none';
      }
    }
  }

  return cellsByStudent;
}

/**
 * Builds the teacher class overview payload from a normalised class dataset.
 *
 * @param {Object} dataset
 * @returns {Object}
 */
export function buildOverview(dataset) {
  const classInfo = dataset?.class || { id: null, name: null, subject: null };
  const students = dataset?.students || [];
  const questions = dataset?.questions || [];
  const answers = dataset?.answers || [];

  const studentIds = new Set(students.map((s) => s.id));
  const questionIds = new Set(questions.map((q) => q.id));

  const studentsWithSubmissions = new Set();
  const usableQuestionsByStudent = new Map();

  let totalAnalysedAnswers = 0;
  let totalCorrectAnswers = 0;
  let pendingAnalysisCount = 0;

  for (const ans of answers) {
    if (!studentIds.has(ans.student_id) || !questionIds.has(ans.question_id)) {
      continue;
    }

    studentsWithSubmissions.add(ans.student_id);

    if (ans.analysed) {
      totalAnalysedAnswers += 1;
      if (ans.is_correct === true) {
        totalCorrectAnswers += 1;
      }

      if (!usableQuestionsByStudent.has(ans.student_id)) {
        usableQuestionsByStudent.set(ans.student_id, new Set());
      }
      usableQuestionsByStudent.get(ans.student_id).add(ans.question_id);
    } else {
      pendingAnalysisCount += 1;
    }
  }

  const questionCount = questions.length;
  let completedStudents = 0;
  if (questionCount > 0) {
    for (const answeredSet of usableQuestionsByStudent.values()) {
      if (answeredSet.size === questionCount) {
        completedStudents += 1;
      }
    }
  }

  const classAccuracy =
    totalAnalysedAnswers > 0 ? totalCorrectAnswers / totalAnalysedAnswers : null;

  const cellsByStudent = computeStudentTopicCells(dataset);
  let studentsNeedingAttention = 0;
  for (const studentId of Object.keys(cellsByStudent)) {
    const topicCells = Object.values(cellsByStudent[studentId]);
    if (topicCells.some((cell) => cell.level === 'critical')) {
      studentsNeedingAttention += 1;
    }
  }

  return {
    class: {
      id: classInfo.id,
      name: classInfo.name,
      subject: classInfo.subject,
    },
    student_count: students.length,
    question_count: questionCount,
    students_with_submissions: studentsWithSubmissions.size,
    completed_students: completedStudents,
    total_analysed_answers: totalAnalysedAnswers,
    pending_analysis_count: pendingAnalysisCount,
    class_accuracy: classAccuracy,
    students_needing_attention: studentsNeedingAttention,
  };
}

/**
 * Builds the deduplicated, sorted list of topics from a class's questions.
 * Preserves the first-seen original casing (trimmed) as `label` and sorts by `label` ascending.
 *
 * @param {Array<{topic: string, topic_key?: string}>} questions
 * @returns {Array<{key: string, label: string, question_count: number}>}
 */
export function buildTopicList(questions) {
  const topicMap = new Map();

  for (const q of questions || []) {
    const key = q.topic_key ?? normaliseTopicKey(q.topic);
    if (!key) continue;

    if (!topicMap.has(key)) {
      const label = typeof q.topic === 'string' ? q.topic.trim() : key;
      topicMap.set(key, { key, label, question_count: 0 });
    }
    topicMap.get(key).question_count += 1;
  }

  return [...topicMap.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Computes a student's overall answered count and accuracy (0..1 or null)
 * across their topic cells.
 *
 * @param {Record<string, {attempts: number, correct: number}>} studentCells
 * @returns {{answered_count: number, overall_accuracy: number|null}}
 */
export function computeStudentOverallStats(studentCells) {
  let answeredCount = 0;
  let totalCorrect = 0;

  for (const cell of Object.values(studentCells || {})) {
    answeredCount += cell.attempts;
    totalCorrect += cell.correct;
  }

  return {
    answered_count: answeredCount,
    overall_accuracy: answeredCount > 0 ? totalCorrect / answeredCount : null,
  };
}

/**
 * Builds the teacher gap-heatmap payload (aggregate-only) from a normalised class dataset.
 *
 * @param {Object} dataset
 * @returns {Object}
 */
export function buildHeatmap(dataset) {
  const students = dataset?.students || [];
  const questions = dataset?.questions || [];
  const answers = dataset?.answers || [];

  const topics = buildTopicList(questions);
  const cellsByStudent = computeStudentTopicCells(dataset);

  const studentIds = new Set(students.map((s) => s.id));
  const questionIds = new Set(questions.map((q) => q.id));

  let pendingAnalysisCount = 0;
  for (const ans of answers) {
    if (!studentIds.has(ans.student_id) || !questionIds.has(ans.question_id)) {
      continue;
    }
    if (!ans.analysed) {
      pendingAnalysisCount += 1;
    }
  }

  const sortedStudents = [...students].sort(
    (a, b) => (a.full_name || '').localeCompare(b.full_name || '') || a.id.localeCompare(b.id)
  );

  const studentRows = sortedStudents.map((student) => {
    const rawCells = cellsByStudent[student.id] || {};
    const cells = {};
    for (const topic of topics) {
      cells[topic.key] = rawCells[topic.key] || {
        attempts: 0,
        correct: 0,
        accuracy: null,
        level: 'none',
      };
    }

    const { answered_count, overall_accuracy } = computeStudentOverallStats(cells);

    return {
      id: student.id,
      full_name: student.full_name,
      answered_count,
      overall_accuracy,
      cells,
    };
  });

  return {
    topics,
    students: studentRows,
    thresholds: { ...INSIGHT_THRESHOLDS },
    pending_analysis_count: pendingAnalysisCount,
  };
}
