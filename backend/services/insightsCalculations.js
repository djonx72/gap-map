/**
 * Pure calculation functions for GapMap Teacher Insights.
 * No database imports, no Express req/res objects.
 */

export const INSIGHT_THRESHOLDS = Object.freeze({
  strong: 0.8,
  weak: 0.5,
});

export const REPORT_MIN_CLASS_ANSWERS = 5;
export const REPORT_MIN_TOPIC_ATTEMPTS = 3;
export const REPORT_MAX_GAPS = 3;

/**
 * Matches the AI-failure fallback root_gap returned by backend/ai/analyseAnswer.js
 * ('Unable to diagnose — AI engine error', confidence_score: 0.00).
 * If that fallback text ever changes in analyseAnswer.js, update this constant here.
 */
export const FALLBACK_ROOT_GAP_PREFIX = 'Unable to diagnose';

/**
 * Matches the blank-answer root_gap returned by backend/ai/analyseAnswer.js
 * ('No answer submitted', confidence_score: 1.00).
 * Excluded from common_gaps so blank submissions do not masquerade as conceptual gaps.
 */
export const BLANK_ANSWER_ROOT_GAP = 'No answer submitted';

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
 * Builds a canonical `{ [normalisedKey]: label }` map from a class's questions.
 * For each normalised topic key, picks the most frequent trimmed original casing;
 * ties are broken by earliest `created_at` (then earliest encounter order).
 *
 * @param {Array<{topic: string, topic_key?: string, created_at?: string|null}>} questions
 * @returns {Record<string, string>}
 */
export function buildTopicLabelMap(questions) {
  // key -> Map<trimmedLabel, { count: number, earliestTs: number, firstIndex: number }>
  const variantsByKey = new Map();

  (questions || []).forEach((q, idx) => {
    const key = q.topic_key ?? normaliseTopicKey(q.topic);
    if (!key) return;

    const trimmed = typeof q.topic === 'string' ? q.topic.trim() : key;
    const parsedTs = q.created_at ? Date.parse(q.created_at) : Number.POSITIVE_INFINITY;
    const ts = Number.isNaN(parsedTs) ? Number.POSITIVE_INFINITY : parsedTs;

    if (!variantsByKey.has(key)) {
      variantsByKey.set(key, new Map());
    }
    const variantMap = variantsByKey.get(key);
    const existing = variantMap.get(trimmed);
    if (!existing) {
      variantMap.set(trimmed, { count: 1, earliestTs: ts, firstIndex: idx });
    } else {
      existing.count += 1;
      if (ts < existing.earliestTs) {
        existing.earliestTs = ts;
      }
    }
  });

  const labelMap = {};
  for (const [key, variantMap] of variantsByKey.entries()) {
    let bestLabel = key;
    let bestStats = null;

    for (const [label, stats] of variantMap.entries()) {
      if (
        !bestStats ||
        stats.count > bestStats.count ||
        (stats.count === bestStats.count && stats.earliestTs < bestStats.earliestTs) ||
        (stats.count === bestStats.count &&
          stats.earliestTs === bestStats.earliestTs &&
          stats.firstIndex < bestStats.firstIndex)
      ) {
        bestLabel = label;
        bestStats = stats;
      }
    }

    labelMap[key] = bestLabel;
  }

  return labelMap;
}

/**
 * Builds the deduplicated, sorted list of topics from a class's questions.
 * Uses `buildTopicLabelMap` so topic labels are identical across all endpoints.
 *
 * @param {Array<{topic: string, topic_key?: string, created_at?: string|null}>} questions
 * @returns {Array<{key: string, label: string, question_count: number}>}
 */
export function buildTopicList(questions) {
  const labelMap = buildTopicLabelMap(questions);
  const countByKey = new Map();

  for (const q of questions || []) {
    const key = q.topic_key ?? normaliseTopicKey(q.topic);
    if (!key) continue;
    countByKey.set(key, (countByKey.get(key) || 0) + 1);
  }

  return [...countByKey.entries()]
    .map(([key, question_count]) => ({
      key,
      label: labelMap[key] ?? key,
      question_count,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * Computes a student's overall answered count (all saved answers in this class,
 * including those awaiting analysis) and overall accuracy (0..1 or null, computed
 * strictly from usable analysed answers).
 *
 * @param {Record<string, {attempts: number, correct: number}>} studentCells
 * @param {number} [savedAnswerCount] - Total saved latest answers for this student in this class.
 * @returns {{answered_count: number, overall_accuracy: number|null}}
 */
export function computeStudentOverallStats(studentCells, savedAnswerCount) {
  let analysedCount = 0;
  let totalCorrect = 0;

  for (const cell of Object.values(studentCells || {})) {
    analysedCount += cell.attempts;
    totalCorrect += cell.correct;
  }

  const answeredCount =
    typeof savedAnswerCount === 'number' ? savedAnswerCount : analysedCount;

  return {
    answered_count: answeredCount,
    overall_accuracy: analysedCount > 0 ? totalCorrect / analysedCount : null,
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
  const savedAnswersByStudent = new Map();
  for (const ans of answers) {
    if (!studentIds.has(ans.student_id) || !questionIds.has(ans.question_id)) {
      continue;
    }
    savedAnswersByStudent.set(
      ans.student_id,
      (savedAnswersByStudent.get(ans.student_id) || 0) + 1
    );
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

    const savedCount = savedAnswersByStudent.get(student.id) || 0;
    const { answered_count, overall_accuracy } = computeStudentOverallStats(cells, savedCount);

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

/**
 * Builds the single-student drill-down payload for a teacher from a normalised class dataset.
 * Returns null if `studentId` is not among the class's enrolled students.
 *
 * @param {Object} dataset
 * @param {string} studentId
 * @returns {Object|null}
 */
export function buildStudentDetail(dataset, studentId) {
  const students = dataset?.students || [];
  const questions = dataset?.questions || [];
  const answers = dataset?.answers || [];

  const student = students.find((s) => s.id === studentId);
  if (!student) {
    return null;
  }

  const questionIds = new Set(questions.map((q) => q.id));
  const topicLabelMap = buildTopicLabelMap(questions);
  const topicList = buildTopicList(questions);
  const cellsByStudent = computeStudentTopicCells(dataset);
  const studentCells = cellsByStudent[student.id] || {};

  const studentAnswers = answers
    .filter((ans) => ans.student_id === student.id && questionIds.has(ans.question_id))
    .sort((a, b) => {
      const tsA = a.submitted_at ? Date.parse(a.submitted_at) : 0;
      const tsB = b.submitted_at ? Date.parse(b.submitted_at) : 0;
      if (tsA !== tsB) return tsA - tsB;
      return String(a.submission_id || a.question_id).localeCompare(
        String(b.submission_id || b.question_id)
      );
    });

  let analysedCount = 0;
  let correctCount = 0;

  const formattedAnswers = studentAnswers.map((ans) => {
    const analysed = Boolean(ans.analysed);
    if (analysed) {
      analysedCount += 1;
      if (ans.is_correct === true) {
        correctCount += 1;
      }
    }

    const ansTopicKey = ans.topic_key ?? normaliseTopicKey(ans.topic);

    return {
      question_id: ans.question_id,
      topic: topicLabelMap[ansTopicKey] ?? (typeof ans.topic === 'string' ? ans.topic.trim() : ''),
      type: ans.question_type,
      difficulty: ans.difficulty,
      question_text: ans.question_content,
      options: ans.question_type === 'mcq' ? (ans.options ?? null) : null,
      student_answer: ans.answer_content,
      correct_answer: ans.correct_answer,
      analysed,
      is_correct: analysed ? Boolean(ans.is_correct) : null,
      root_gap: analysed ? (ans.root_gap ?? null) : null,
      explanation: analysed ? (ans.explanation ?? null) : null,
      teacher_report: analysed ? (ans.teacher_report ?? null) : null,
      confidence_score: analysed ? (ans.confidence_score ?? null) : null,
      submitted_at: ans.submitted_at,
    };
  });

  const topics = topicList.map((topic) => {
    const cell = studentCells[topic.key] || {
      attempts: 0,
      correct: 0,
      accuracy: null,
      level: 'none',
    };
    return {
      key: topic.key,
      label: topic.label,
      attempts: cell.attempts,
      correct: cell.correct,
      accuracy: cell.accuracy,
      level: cell.level,
    };
  });

  return {
    student: {
      id: student.id,
      full_name: student.full_name,
    },
    summary: {
      answered_count: formattedAnswers.length,
      analysed_count: analysedCount,
      correct_count: correctCount,
      accuracy: analysedCount > 0 ? correctCount / analysedCount : null,
    },
    topics,
    answers: formattedAnswers,
  };
}

/**
 * Groups and ranks recurring conceptual root gaps from usable incorrect answers.
 * - Includes only `analysed === true`, `is_correct === false`, and non-empty `root_gap`.
 * - Excludes AI-failure fallback gaps and `'No answer submitted'`.
 * - Groups case-insensitively after trimming; displays the most frequent original casing.
 *
 * @param {Array<Object>} answers
 * @param {number} [limit=5]
 * @returns {Array<{root_gap: string, count: number}>}
 */
export function computeCommonGaps(answers, limit = 5) {
  const blankKey = BLANK_ANSWER_ROOT_GAP.toLowerCase();
  // groupKey -> { count: number, variants: Map<trimmedLabel, { count: number, firstIndex: number }> }
  const groups = new Map();

  (answers || []).forEach((ans, idx) => {
    if (!ans.analysed || ans.is_correct !== false) return;
    if (typeof ans.root_gap !== 'string') return;

    const trimmed = ans.root_gap.trim();
    if (!trimmed) return;
    if (trimmed.startsWith(FALLBACK_ROOT_GAP_PREFIX)) return;

    const groupKey = trimmed.toLowerCase();
    if (groupKey === blankKey) return;

    if (!groups.has(groupKey)) {
      groups.set(groupKey, { count: 0, variants: new Map() });
    }
    const group = groups.get(groupKey);
    group.count += 1;

    const existingVariant = group.variants.get(trimmed);
    if (!existingVariant) {
      group.variants.set(trimmed, { count: 1, firstIndex: idx });
    } else {
      existingVariant.count += 1;
    }
  });

  const ranked = [];
  for (const group of groups.values()) {
    let bestLabel = '';
    let bestStats = null;
    for (const [label, stats] of group.variants.entries()) {
      if (
        !bestStats ||
        stats.count > bestStats.count ||
        (stats.count === bestStats.count && stats.firstIndex < bestStats.firstIndex)
      ) {
        bestLabel = label;
        bestStats = stats;
      }
    }
    ranked.push({ root_gap: bestLabel, count: group.count });
  }

  return ranked
    .sort((a, b) => b.count - a.count || a.root_gap.localeCompare(b.root_gap))
    .slice(0, limit);
}

/**
 * Builds the class-wide topic drill-down payload from a normalised class dataset.
 * Normalises `rawTopicKey` via `normaliseTopicKey` so callers may pass either the key or label.
 * Returns null if no question in the class matches that normalised topic.
 *
 * @param {Object} dataset
 * @param {string} rawTopicKey
 * @returns {Object|null}
 */
export function buildTopicDetail(dataset, rawTopicKey) {
  const topicKey = normaliseTopicKey(rawTopicKey);
  if (!topicKey) return null;

  const students = dataset?.students || [];
  const questions = dataset?.questions || [];
  const answers = dataset?.answers || [];

  const topicQuestions = questions.filter(
    (q) => (q.topic_key ?? normaliseTopicKey(q.topic)) === topicKey
  );
  if (topicQuestions.length === 0) {
    return null;
  }

  const topicLabelMap = buildTopicLabelMap(questions);
  const label = topicLabelMap[topicKey] ?? topicKey;

  const studentIds = new Set(students.map((s) => s.id));
  const topicQuestionIds = new Set(topicQuestions.map((q) => q.id));

  // Filter answers belonging to enrolled students on this topic's questions
  const topicAnswers = answers.filter(
    (ans) => studentIds.has(ans.student_id) && topicQuestionIds.has(ans.question_id)
  );

  // Per-question usable stats
  const questionStats = new Map(
    topicQuestions.map((q) => [q.id, { attempts: 0, correct: 0 }])
  );
  let totalAttempts = 0;
  let totalCorrect = 0;

  for (const ans of topicAnswers) {
    if (!ans.analysed) continue;
    totalAttempts += 1;
    const qStat = questionStats.get(ans.question_id);
    if (qStat) qStat.attempts += 1;
    if (ans.is_correct === true) {
      totalCorrect += 1;
      if (qStat) qStat.correct += 1;
    }
  }

  // Per-student cells for this topic, weakest first, no-data last
  const cellsByStudent = computeStudentTopicCells(dataset);
  let studentsAttempted = 0;

  const studentRows = students
    .map((student) => {
      const cell = cellsByStudent[student.id]?.[topicKey] || {
        attempts: 0,
        correct: 0,
        accuracy: null,
        level: 'none',
      };
      if (cell.attempts > 0) {
        studentsAttempted += 1;
      }
      return {
        id: student.id,
        full_name: student.full_name,
        attempts: cell.attempts,
        correct: cell.correct,
        accuracy: cell.accuracy,
        level: cell.level,
      };
    })
    .sort((a, b) => {
      const aHasData = a.accuracy !== null;
      const bHasData = b.accuracy !== null;
      if (aHasData && !bHasData) return -1;
      if (!aHasData && bHasData) return 1;
      if (aHasData && bHasData && a.accuracy !== b.accuracy) {
        return a.accuracy - b.accuracy;
      }
      return (a.full_name || '').localeCompare(b.full_name || '') || a.id.localeCompare(b.id);
    });

  const questionRows = topicQuestions
    .map((q) => {
      const stat = questionStats.get(q.id) || { attempts: 0, correct: 0 };
      const parsedTs = q.created_at ? Date.parse(q.created_at) : Number.POSITIVE_INFINITY;
      return {
        id: q.id,
        question_text: q.content,
        type: q.type,
        difficulty: q.difficulty,
        attempts: stat.attempts,
        correct: stat.correct,
        accuracy: stat.attempts > 0 ? stat.correct / stat.attempts : null,
        _createdTs: Number.isNaN(parsedTs) ? Number.POSITIVE_INFINITY : parsedTs,
      };
    })
    .sort((a, b) => {
      const aHasData = a.accuracy !== null;
      const bHasData = b.accuracy !== null;
      if (aHasData && !bHasData) return -1;
      if (!aHasData && bHasData) return 1;
      if (aHasData && bHasData && a.accuracy !== b.accuracy) {
        return a.accuracy - b.accuracy;
      }
      if (a._createdTs !== b._createdTs) {
        return a._createdTs - b._createdTs;
      }
      return String(a.id).localeCompare(String(b.id));
    })
    .map(({ _createdTs, ...row }) => row);

  return {
    topic: {
      key: topicKey,
      label,
      question_count: topicQuestions.length,
    },
    summary: {
      attempts: totalAttempts,
      correct: totalCorrect,
      accuracy: totalAttempts > 0 ? totalCorrect / totalAttempts : null,
      students_attempted: studentsAttempted,
      students_total: students.length,
    },
    students: studentRows,
    common_gaps: computeCommonGaps(topicAnswers, 5),
    questions: questionRows,
  };
}

/**
 * Ranks the top 3 weak topics for a class report using deterministic code-side scoring:
 *  - Guard rail 1: at least REPORT_MIN_CLASS_ANSWERS (5) usable analysed answers in class,
 *    otherwise returns `{ canGenerate: false, reason: 'insufficient_data', ... }`.
 *  - Eligible topics: attempts >= REPORT_MIN_TOPIC_ATTEMPTS (3) AND accuracy < INSIGHT_THRESHOLDS.strong (0.8).
 *  - Priority = (1 - topic_accuracy) * students_attempted.
 *  - Guard rail 2: if no topic qualifies, returns `{ canGenerate: false, reason: 'no_significant_gaps', ... }`.
 *  - Privacy: returns ONLY canonical topic labels, aggregate numbers, and grouped root_gap strings
 *    (no student names, student IDs, raw answers, or teacher_report text).
 *
 * @param {Object} dataset
 * @returns {Object}
 */
export function prepareReportCandidates(dataset) {
  const students = dataset?.students || [];
  const questions = dataset?.questions || [];
  const answers = dataset?.answers || [];

  const studentIds = new Set(students.map((s) => s.id));
  const questionIds = new Set(questions.map((q) => q.id));

  const usableAnswers = answers.filter(
    (ans) => ans.analysed && studentIds.has(ans.student_id) && questionIds.has(ans.question_id)
  );
  const studentsWithUsable = new Set(usableAnswers.map((ans) => ans.student_id));

  const based_on = {
    students: studentsWithUsable.size,
    analysed_answers: usableAnswers.length,
  };

  if (usableAnswers.length < REPORT_MIN_CLASS_ANSWERS) {
    return {
      canGenerate: false,
      reason: 'insufficient_data',
      based_on,
      candidates: [],
    };
  }

  const topicLabelMap = buildTopicLabelMap(questions);
  const cellsByStudent = computeStudentTopicCells(dataset);

  // Group usable answers by normalised topic key
  const answersByTopic = new Map();
  for (const ans of usableAnswers) {
    const key = ans.topic_key ?? normaliseTopicKey(ans.topic);
    if (!key) continue;
    if (!answersByTopic.has(key)) {
      answersByTopic.set(key, []);
    }
    answersByTopic.get(key).push(ans);
  }

  const eligible = [];

  for (const [topicKey, label] of Object.entries(topicLabelMap)) {
    const topicAnswers = answersByTopic.get(topicKey) || [];
    const attempts = topicAnswers.length;
    if (attempts < REPORT_MIN_TOPIC_ATTEMPTS) continue;

    let correct = 0;
    for (const ans of topicAnswers) {
      if (ans.is_correct === true) correct += 1;
    }
    const accuracy = correct / attempts;
    if (accuracy >= INSIGHT_THRESHOLDS.strong) continue;

    let studentsAttempted = 0;
    let studentsAffected = 0;
    for (const student of students) {
      const cell = cellsByStudent[student.id]?.[topicKey];
      if (!cell || cell.attempts === 0) continue;
      studentsAttempted += 1;
      if (cell.accuracy !== null && cell.accuracy < INSIGHT_THRESHOLDS.weak) {
        studentsAffected += 1;
      }
    }

    const priority = (1 - accuracy) * studentsAttempted;
    const rootGaps = computeCommonGaps(topicAnswers, 5).map((g) => g.root_gap);

    eligible.push({
      topic_key: topicKey,
      topic: label,
      priority,
      students_attempted: studentsAttempted,
      evidence: {
        accuracy,
        attempts,
        students_affected: studentsAffected,
      },
      root_gaps: rootGaps,
    });
  }

  if (eligible.length === 0) {
    return {
      canGenerate: false,
      reason: 'no_significant_gaps',
      based_on,
      candidates: [],
    };
  }

  const candidates = eligible
    .sort(
      (a, b) =>
        b.priority - a.priority ||
        a.evidence.accuracy - b.evidence.accuracy ||
        a.topic.localeCompare(b.topic)
    )
    .slice(0, REPORT_MAX_GAPS)
    .map((item, idx) => ({
      rank: idx + 1,
      topic_key: item.topic_key,
      topic: item.topic,
      students_attempted: item.students_attempted,
      evidence: item.evidence,
      root_gaps: item.root_gaps,
    }));

  return {
    canGenerate: true,
    reason: null,
    based_on,
    candidates,
  };
}
