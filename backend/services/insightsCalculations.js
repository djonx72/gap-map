/**
 * Pure calculation functions for GapMap Teacher Insights.
 * No database imports, no Express req/res objects.
 *
 * Concept attribution rule (groupBy = 'concept'):
 *   - Wrong answers count against the AI-diagnosed root-gap concept (`analysis.concept_id`).
 *   - Correct answers count for the question's tagged concept (`question.concept_id`).
 *   - In both cases this resolves via `effective_concept_id = analysis.concept_id ?? question.concept_id ?? null`.
 *   - Pending answers (awaiting a usable analysis) are attributed to the question's tagged concept (`question.concept_id`).
 *   - Usable answers with no effective concept are counted in `unclassified_count` and excluded from the concept grid.
 */

export const INSIGHT_THRESHOLDS = Object.freeze({
  strong: 0.8,
  weak: 0.5,
});

export const REPORT_MIN_CLASS_ANSWERS = 5;
export const REPORT_MIN_TOPIC_ATTEMPTS = 3;
export const REPORT_MAX_GAPS = 3;
export const REPORT_MAX_CHECKIN_CANDIDATES = 8;
export const REPORT_MAX_CHECKIN_SELECTED = 5;
export const NEEDS_ATTENTION_MIN_ANSWERS = 3;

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
 * Resolves the effective concept ID for a normalised answer record:
 *   - Usable answer: `analysis.concept_id ?? question.concept_id ?? null`
 *     (wrong answers carry the diagnosed root concept; correct answers carry the question's tagged concept).
 *   - Pending answer: `question.concept_id ?? null`.
 */
export function getEffectiveConceptId(answer) {
  if (!answer) return null;
  if (answer.analysed) {
    return (
      answer.effective_concept_id ??
      answer.analysis_concept_id ??
      answer.concept_id ??
      answer.question_concept_id ??
      null
    );
  }
  return answer.question_concept_id ?? null;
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
 * Creates a grouping strategy for either `'topic'` (default) or `'concept'` mode.
 * Centralises column discovery, key extraction, and label resolution so all
 * pure builders share one analytics pipeline.
 */
export function createGroupingStrategy(dataset, groupBy = 'topic') {
  const mode = groupBy === 'concept' ? 'concept' : 'topic';
  const questions = dataset?.questions || [];
  const answers = dataset?.answers || [];
  const students = dataset?.students || [];
  const conceptNames = dataset?.conceptNames || {};

  if (mode === 'concept') {
    const studentIdSet = new Set(students.map((s) => s.id));
    const questionIdSet = new Set(questions.map((q) => q.id));

    const keyOfQuestion = (q) => (q?.concept_id ? String(q.concept_id) : '');
    const keyOfUsableAnswer = (ans) => {
      const id = getEffectiveConceptId(ans);
      return id ? String(id) : '';
    };
    const keyOfPendingAnswer = (ans) =>
      ans?.question_concept_id ? String(ans.question_concept_id) : '';
    const labelForKey = (key) => conceptNames[key] ?? key;
    const normaliseLookupKey = (rawKey) => (typeof rawKey === 'string' ? rawKey.trim() : '');

    // Distinct effective concepts present in the data + concepts tagged on class questions
    const questionCountByKey = new Map();
    const allKeys = new Set();

    for (const q of questions) {
      const k = keyOfQuestion(q);
      if (!k) continue;
      allKeys.add(k);
      questionCountByKey.set(k, (questionCountByKey.get(k) || 0) + 1);
    }

    for (const ans of answers) {
      if (!studentIdSet.has(ans.student_id) || !questionIdSet.has(ans.question_id)) continue;
      const k = ans.analysed ? keyOfUsableAnswer(ans) : keyOfPendingAnswer(ans);
      if (k) allKeys.add(k);
    }

    const columns = [...allKeys]
      .map((key) => ({
        key,
        label: labelForKey(key),
        question_count: questionCountByKey.get(key) || 0,
      }))
      .sort((a, b) => a.label.localeCompare(b.label) || a.key.localeCompare(b.key));

    return {
      groupBy: 'concept',
      keyOfQuestion,
      keyOfUsableAnswer,
      keyOfPendingAnswer,
      labelForKey,
      normaliseLookupKey,
      columns,
    };
  }

  // Default: 'topic' mode
  const topicLabelMap = buildTopicLabelMap(questions);
  const keyOfQuestion = (q) => q?.topic_key ?? normaliseTopicKey(q?.topic);
  const keyOfUsableAnswer = (ans) => ans?.topic_key ?? normaliseTopicKey(ans?.topic);
  const keyOfPendingAnswer = (ans) => ans?.topic_key ?? normaliseTopicKey(ans?.topic);
  const labelForKey = (key) => topicLabelMap[key] ?? key;
  const normaliseLookupKey = (rawKey) => normaliseTopicKey(rawKey);
  const columns = buildTopicList(questions);

  return {
    groupBy: 'topic',
    keyOfQuestion,
    keyOfUsableAnswer,
    keyOfPendingAnswer,
    labelForKey,
    normaliseLookupKey,
    columns,
  };
}

function makeEmptyCell() {
  return { attempts: 0, correct: 0, pending: 0, accuracy: null, level: 'none' };
}

function countUnclassifiedUsableAnswers(dataset, strategy, studentFilterId = null) {
  if (strategy.groupBy !== 'concept') return 0;
  const studentIds = new Set((dataset?.students || []).map((s) => s.id));
  const questionIds = new Set((dataset?.questions || []).map((q) => q.id));

  let count = 0;
  for (const ans of dataset?.answers || []) {
    if (!ans.analysed) continue;
    if (!studentIds.has(ans.student_id) || !questionIds.has(ans.question_id)) continue;
    if (studentFilterId && ans.student_id !== studentFilterId) continue;
    if (!strategy.keyOfUsableAnswer(ans)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Computes per-student, per-column mastery cells from a normalised class dataset.
 * Counts usable analyses (`answer.analysed === true`) in `attempts`/`correct` and
 * pending answers (`answer.analysed !== true`) in `pending`.
 * A cell with 0 usable attempts (even when `pending > 0`) keeps `accuracy: null` and `level: 'none'`.
 *
 * @param {Object} dataset
 * @param {Object} [options]
 * @param {'topic'|'concept'} [options.groupBy='topic']
 * @param {Object} [options.strategy]
 * @returns {Record<string, Record<string, {attempts: number, correct: number, pending: number, accuracy: number|null, level: string}>>}
 */
export function computeStudentTopicCells(dataset, options = {}) {
  const students = dataset?.students || [];
  const questions = dataset?.questions || [];
  const answers = dataset?.answers || [];
  const strategy = options.strategy ?? createGroupingStrategy(dataset, options.groupBy);

  const columnKeys = new Set(strategy.columns.map((c) => c.key));
  const questionIdSet = new Set(questions.map((q) => q.id));

  // Initialise empty cells for every enrolled student x column
  const cellsByStudent = {};
  const studentIdSet = new Set();
  for (const student of students) {
    studentIdSet.add(student.id);
    const studentCells = {};
    for (const key of columnKeys) {
      studentCells[key] = makeEmptyCell();
    }
    cellsByStudent[student.id] = studentCells;
  }

  // Accumulate usable analysed answers and pending answers
  for (const ans of answers) {
    if (!studentIdSet.has(ans.student_id)) continue;
    if (questionIdSet.size > 0 && ans.question_id && !questionIdSet.has(ans.question_id)) {
      continue;
    }

    const studentCells = cellsByStudent[ans.student_id];

    if (ans.analysed) {
      const key = strategy.keyOfUsableAnswer(ans);
      if (!key) continue;

      if (!studentCells[key]) {
        studentCells[key] = makeEmptyCell();
      }
      studentCells[key].attempts += 1;
      if (ans.is_correct === true) {
        studentCells[key].correct += 1;
      }
    } else {
      const key = strategy.keyOfPendingAnswer(ans);
      if (!key) continue;

      if (!studentCells[key]) {
        studentCells[key] = makeEmptyCell();
      }
      studentCells[key].pending += 1;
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

function resolveNowMs(now) {
  if (typeof now === 'number' && Number.isFinite(now)) return now;
  if (now instanceof Date && Number.isFinite(now.getTime())) return now.getTime();
  return Date.now();
}

/**
 * Shared pure ranking of weak topics/concepts used by BOTH `buildOverview` (`top_gaps`)
 * and `prepareReportCandidates` (class gap report) so overview and report can never disagree.
 *
 * Eligibility: `attempts >= REPORT_MIN_TOPIC_ATTEMPTS` (3) and `accuracy < INSIGHT_THRESHOLDS.strong` (0.8).
 * Priority: `(1 - accuracy) * students_attempted`, tie-broken by `accuracy` asc, then `label` asc.
 */
export function rankWeakColumns(dataset, options = {}) {
  const groupBy = options.groupBy === 'concept' ? 'concept' : 'topic';
  const strategy = options.strategy ?? createGroupingStrategy(dataset, groupBy);

  const students = dataset?.students || [];
  const questions = dataset?.questions || [];
  const answers = dataset?.answers || [];

  const studentIds = new Set(students.map((s) => s.id));
  const questionIds = new Set(questions.map((q) => q.id));

  const usableAnswers = answers.filter(
    (ans) => ans.analysed && studentIds.has(ans.student_id) && questionIds.has(ans.question_id)
  );

  const cellsByStudent = computeStudentTopicCells(dataset, { strategy });

  const answersByKey = new Map();
  for (const ans of usableAnswers) {
    const key = strategy.keyOfUsableAnswer(ans);
    if (!key) continue;
    if (!answersByKey.has(key)) {
      answersByKey.set(key, []);
    }
    answersByKey.get(key).push(ans);
  }

  const eligible = [];

  for (const col of strategy.columns) {
    const colAnswers = answersByKey.get(col.key) || [];
    const attempts = colAnswers.length;
    if (attempts < REPORT_MIN_TOPIC_ATTEMPTS) continue;

    let correct = 0;
    for (const ans of colAnswers) {
      if (ans.is_correct === true) correct += 1;
    }
    const accuracy = correct / attempts;
    if (accuracy >= INSIGHT_THRESHOLDS.strong) continue;

    let studentsAttempted = 0;
    let studentsStruggling = 0;
    for (const student of students) {
      const cell = cellsByStudent[student.id]?.[col.key];
      if (!cell || cell.attempts === 0) continue;
      studentsAttempted += 1;
      if (cell.accuracy !== null && cell.accuracy < INSIGHT_THRESHOLDS.weak) {
        studentsStruggling += 1;
      }
    }

    const priority = (1 - accuracy) * studentsAttempted;
    const rootGaps = computeCommonGaps(colAnswers, 5).map((g) => g.root_gap);

    eligible.push({
      key: col.key,
      label: col.label,
      accuracy,
      attempts,
      students_attempted: studentsAttempted,
      students_struggling: studentsStruggling,
      priority,
      root_gaps: rootGaps,
    });
  }

  return eligible
    .sort(
      (a, b) =>
        b.priority - a.priority ||
        a.accuracy - b.accuracy ||
        a.label.localeCompare(b.label)
    )
    .slice(0, REPORT_MAX_GAPS);
}

/**
 * Builds the class roster payload (students x published/closed quizzes with completion & overdue flags).
 * No response pagination: assumes a single class has at most ~100–200 students (typical JHS class <= 80).
 *
 * @param {Object} dataset
 * @param {Object} [options]
 * @param {number|Date} [options.now]
 * @returns {{ students: Array, quizzes: Array }}
 */
export function buildRoster(dataset, options = {}) {
  const nowMs = resolveNowMs(options.now);
  const students = dataset?.students || [];
  const rawQuizzes = (dataset?.quizzes || []).filter(
    (q) => q.status === 'published' || q.status === 'closed'
  );
  const quizSubmissions = Array.isArray(dataset?.quizSubmissions)
    ? dataset.quizSubmissions
    : dataset?.answers || [];

  const sortedQuizzes = [...rawQuizzes].sort((a, b) => {
    const tsA = a.created_at ? Date.parse(a.created_at) : 0;
    const tsB = b.created_at ? Date.parse(b.created_at) : 0;
    if (tsA !== tsB) return tsA - tsB;
    return (a.title || '').localeCompare(b.title || '') || String(a.id).localeCompare(String(b.id));
  });

  const quizMetaList = sortedQuizzes.map((q) => {
    const questionIds = Array.isArray(q.question_ids) ? q.question_ids : [];
    const questionCount =
      typeof q.question_count === 'number' ? q.question_count : questionIds.length;
    return {
      quiz_id: q.id,
      title: q.title,
      status: q.status,
      due_at: q.due_at ?? null,
      question_count: questionCount,
      _questionIdSet: questionIds.length > 0 ? new Set(questionIds) : null,
    };
  });

  const quizMetaById = new Map(quizMetaList.map((q) => [q.quiz_id, q]));

  // Map `${studentId}::${quizId}` -> { submittedQuestions: Set, analysedQuestions: Set }
  const statsByStudentQuiz = new Map();
  for (const sub of quizSubmissions) {
    if (!sub?.student_id || !sub?.quiz_id || !sub?.question_id) continue;
    const meta = quizMetaById.get(sub.quiz_id);
    if (!meta) continue;
    if (meta._questionIdSet && !meta._questionIdSet.has(sub.question_id)) continue;

    const mapKey = `${sub.student_id}::${sub.quiz_id}`;
    let entry = statsByStudentQuiz.get(mapKey);
    if (!entry) {
      entry = { submitted: new Set(), analysed: new Set(), attemptNumbers: new Set(), attempts_used: 0 };
      statsByStudentQuiz.set(mapKey, entry);
    }
    entry.submitted.add(sub.question_id);
    entry.attemptNumbers.add(sub.attempt_number ?? 1);
    entry.attempts_used = entry.attemptNumbers.size;
    if (sub.analysed) {
      entry.analysed.add(sub.question_id);
    }
  }

  const sortedStudents = [...students].sort(
    (a, b) => (a.full_name || '').localeCompare(b.full_name || '') || a.id.localeCompare(b.id)
  );

  const studentRows = sortedStudents.map((student) => {
    const quizzes = quizMetaList.map((q) => {
      const entry = statsByStudentQuiz.get(`${student.id}::${q.quiz_id}`);
      const submitted_count = entry ? entry.submitted.size : 0;
      const analysed_count = entry ? entry.analysed.size : 0;
      const attempts_used = entry ? entry.attempts_used : 0;
      const completed = q.question_count > 0 && submitted_count >= q.question_count;
      const dueMs = q.due_at ? Date.parse(q.due_at) : Number.NaN;
      const isPastDue = Number.isFinite(dueMs) && dueMs < nowMs;
      const overdue = q.status === 'published' && isPastDue && !completed;

      return {
        quiz_id: q.quiz_id,
        title: q.title,
        status: q.status,
        due_at: q.due_at,
        question_count: q.question_count,
        submitted_count,
        analysed_count,
        attempts_used,
        completed,
        overdue,
      };
    });

    return {
      id: student.id,
      full_name: student.full_name,
      joined_at: student.joined_at ?? null,
      quizzes,
    };
  });

  return {
    students: studentRows,
    quizzes: quizMetaList.map(({ _questionIdSet, ...q }) => q),
  };
}

/**
 * Builds the `needs_attention` list for a class overview:
 *  - `low_average`: >= NEEDS_ATTENTION_MIN_ANSWERS (3) usable answers AND accuracy < weak (0.5).
 *  - `overdue_quiz`: at least one published quiz past `due_at` that is not completed.
 * Sorted by: more reasons first, then lowest average_accuracy (numeric before null), then name asc.
 */
export function computeNeedsAttention(dataset, options = {}) {
  const students = dataset?.students || [];
  const questions = dataset?.questions || [];
  const answers = dataset?.answers || [];

  const studentIds = new Set(students.map((s) => s.id));
  const questionIds = new Set(questions.map((q) => q.id));

  const usableByStudent = new Map();
  for (const ans of answers) {
    if (!ans.analysed) continue;
    if (!studentIds.has(ans.student_id) || !questionIds.has(ans.question_id)) continue;
    let stat = usableByStudent.get(ans.student_id);
    if (!stat) {
      stat = { attempts: 0, correct: 0 };
      usableByStudent.set(ans.student_id, stat);
    }
    stat.attempts += 1;
    if (ans.is_correct === true) stat.correct += 1;
  }

  const roster = buildRoster(dataset, { now: options.now });
  const rosterByStudentId = new Map(roster.students.map((s) => [s.id, s]));

  const list = [];
  for (const student of students) {
    const stat = usableByStudent.get(student.id) || { attempts: 0, correct: 0 };
    const hasEnoughAnswers = stat.attempts >= NEEDS_ATTENTION_MIN_ANSWERS;
    const average_accuracy = hasEnoughAnswers ? stat.correct / stat.attempts : null;

    const rosterEntry = rosterByStudentId.get(student.id);
    const overdue_quizzes = (rosterEntry?.quizzes || [])
      .filter((q) => q.overdue)
      .map((q) => ({ quiz_id: q.quiz_id, title: q.title }));

    const reasons = [];
    if (hasEnoughAnswers && average_accuracy < INSIGHT_THRESHOLDS.weak) {
      reasons.push('low_average');
    }
    if (overdue_quizzes.length > 0) {
      reasons.push('overdue_quiz');
    }

    if (reasons.length > 0) {
      list.push({
        id: student.id,
        full_name: student.full_name,
        reasons,
        average_accuracy,
        overdue_quizzes,
      });
    }
  }

  return list.sort((a, b) => {
    if (b.reasons.length !== a.reasons.length) {
      return b.reasons.length - a.reasons.length;
    }
    const aHasAcc = a.average_accuracy !== null;
    const bHasAcc = b.average_accuracy !== null;
    if (aHasAcc && !bHasAcc) return -1;
    if (!aHasAcc && bHasAcc) return 1;
    if (aHasAcc && bHasAcc && a.average_accuracy !== b.average_accuracy) {
      return a.average_accuracy - b.average_accuracy;
    }
    return (a.full_name || '').localeCompare(b.full_name || '') || a.id.localeCompare(b.id);
  });
}

/**
 * Builds the teacher class overview payload from a normalised class dataset.
 *
 * @param {Object} dataset
 * @param {Object} [options]
 * @param {'topic'|'concept'} [options.groupBy='topic']
 * @param {number|Date} [options.now]
 * @returns {Object}
 */
export function buildOverview(dataset, options = {}) {
  const groupBy = options.groupBy === 'concept' ? 'concept' : 'topic';
  const strategy = options.strategy ?? createGroupingStrategy(dataset, groupBy);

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

  const rankedGaps = rankWeakColumns(dataset, { strategy });
  const top_gaps = rankedGaps.map((g) => ({
    key: g.key,
    label: g.label,
    accuracy: g.accuracy,
    attempts: g.attempts,
    students_struggling: g.students_struggling,
  }));

  const needs_attention = computeNeedsAttention(dataset, { now: options.now });

  return {
    class: {
      id: classInfo.id,
      name: classInfo.name,
      subject: classInfo.subject,
    },
    group_by: strategy.groupBy,
    unclassified_count: countUnclassifiedUsableAnswers(dataset, strategy),
    student_count: students.length,
    question_count: questionCount,
    students_with_submissions: studentsWithSubmissions.size,
    completed_students: completedStudents,
    total_analysed_answers: totalAnalysedAnswers,
    pending_analysis_count: pendingAnalysisCount,
    class_accuracy: classAccuracy,
    students_needing_attention: needs_attention.length,
    top_gaps,
    needs_attention,
  };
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
 * Keeps existing field names (`topics[]`, `cells{key}`) in both topic and concept modes,
 * and adds `group_by`, `unclassified_count`, and per-cell `pending`.
 *
 * @param {Object} dataset
 * @param {Object} [options]
 * @param {'topic'|'concept'} [options.groupBy='topic']
 * @returns {Object}
 */
export function buildHeatmap(dataset, options = {}) {
  const groupBy = options.groupBy === 'concept' ? 'concept' : 'topic';
  const strategy = options.strategy ?? createGroupingStrategy(dataset, groupBy);

  const students = dataset?.students || [];
  const questions = dataset?.questions || [];
  const answers = dataset?.answers || [];

  const topics = strategy.columns;
  const cellsByStudent = computeStudentTopicCells(dataset, { strategy });

  const studentIds = new Set(students.map((s) => s.id));
  const questionIds = new Set(questions.map((q) => q.id));

  let pendingAnalysisCount = 0;
  const savedAnswersByStudent = new Map();
  const usableStatsByStudent = new Map();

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
    } else {
      const prev = usableStatsByStudent.get(ans.student_id) || { attempts: 0, correct: 0 };
      prev.attempts += 1;
      if (ans.is_correct === true) prev.correct += 1;
      usableStatsByStudent.set(ans.student_id, prev);
    }
  }

  const sortedStudents = [...students].sort(
    (a, b) => (a.full_name || '').localeCompare(b.full_name || '') || a.id.localeCompare(b.id)
  );

  const studentRows = sortedStudents.map((student) => {
    const rawCells = cellsByStudent[student.id] || {};
    const cells = {};
    for (const col of topics) {
      cells[col.key] = rawCells[col.key] || makeEmptyCell();
    }

    const savedCount = savedAnswersByStudent.get(student.id) || 0;
    const usable = usableStatsByStudent.get(student.id);
    const overall_accuracy =
      usable && usable.attempts > 0 ? usable.correct / usable.attempts : null;

    return {
      id: student.id,
      full_name: student.full_name,
      answered_count: savedCount,
      overall_accuracy,
      cells,
    };
  });

  return {
    group_by: strategy.groupBy,
    unclassified_count: countUnclassifiedUsableAnswers(dataset, strategy),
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
 * @param {Object} [options]
 * @param {'topic'|'concept'} [options.groupBy='topic']
 * @returns {Object|null}
 */
export function buildStudentDetail(dataset, studentId, options = {}) {
  const groupBy = options.groupBy === 'concept' ? 'concept' : 'topic';
  const strategy = options.strategy ?? createGroupingStrategy(dataset, groupBy);

  const students = dataset?.students || [];
  const questions = dataset?.questions || [];
  const answers = dataset?.answers || [];
  const conceptNames = dataset?.conceptNames || {};

  const student = students.find((s) => s.id === studentId);
  if (!student) {
    return null;
  }

  const questionIds = new Set(questions.map((q) => q.id));
  const topicLabelMap = buildTopicLabelMap(questions);
  const columns = strategy.columns;
  const cellsByStudent = computeStudentTopicCells(dataset, { strategy });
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
    const effectiveConceptId = getEffectiveConceptId(ans);
    const conceptName =
      ans.concept_name ??
      (effectiveConceptId ? (conceptNames[effectiveConceptId] ?? null) : null);

    return {
      question_id: ans.question_id,
      topic: topicLabelMap[ansTopicKey] ?? (typeof ans.topic === 'string' ? ans.topic.trim() : ''),
      concept: conceptName,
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
      attempt_number: ans.attempt_number ?? 1,
    };
  });

  const topics = columns.map((col) => {
    const cell = studentCells[col.key] || makeEmptyCell();
    return {
      key: col.key,
      label: col.label,
      attempts: cell.attempts,
      correct: cell.correct,
      pending: cell.pending,
      accuracy: cell.accuracy,
      level: cell.level,
    };
  });

  const attemptSourceRows = Array.isArray(dataset?.quizSubmissions)
    ? dataset.quizSubmissions.filter((row) => row.student_id === student.id && row.quiz_id)
    : studentAnswers.filter((row) => row.quiz_id);

  const attemptBuckets = new Map();
  for (const row of attemptSourceRows) {
    const attemptNumber = row.attempt_number ?? 1;
    const key = `${row.quiz_id}:${attemptNumber}`;
    let bucket = attemptBuckets.get(key);
    if (!bucket) {
      bucket = {
        quiz_id: row.quiz_id,
        attempt_number: attemptNumber,
        submitted_at: row.submitted_at ?? null,
        analysed_count: 0,
        correct_count: 0,
      };
      attemptBuckets.set(key, bucket);
    }
    if (row.submitted_at && (!bucket.submitted_at || Date.parse(row.submitted_at) >= Date.parse(bucket.submitted_at))) {
      bucket.submitted_at = row.submitted_at;
    }
    if (row.analysed) {
      bucket.analysed_count += 1;
      if (row.is_correct === true) {
        bucket.correct_count += 1;
      }
    }
  }

  const attempts = [...attemptBuckets.values()]
    .map((bucket) => ({
      quiz_id: bucket.quiz_id,
      attempt_number: bucket.attempt_number,
      submitted_at: bucket.submitted_at,
      score: bucket.analysed_count > 0 ? bucket.correct_count / bucket.analysed_count : null,
    }))
    .sort((a, b) => {
      const cmpQuiz = String(a.quiz_id).localeCompare(String(b.quiz_id));
      if (cmpQuiz !== 0) return cmpQuiz;
      return a.attempt_number - b.attempt_number;
    });

  return {
    attempts,
    group_by: strategy.groupBy,
    unclassified_count: countUnclassifiedUsableAnswers(dataset, strategy, student.id),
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
 * Builds the class-wide drill-down payload for one topic (or one concept when `groupBy === 'concept'`).
 * Returns null if the requested key is not present in this class/quiz dataset.
 *
 * @param {Object} dataset
 * @param {string} rawKey
 * @param {Object} [options]
 * @param {'topic'|'concept'} [options.groupBy='topic']
 * @param {string[]} [options.buildsOn=[]] - Prerequisite concept names (concept mode)
 * @returns {Object|null}
 */
export function buildTopicDetail(dataset, rawKey, options = {}) {
  const groupBy = options.groupBy === 'concept' ? 'concept' : 'topic';
  const strategy = options.strategy ?? createGroupingStrategy(dataset, groupBy);
  const buildsOn = Array.isArray(options.buildsOn) ? options.buildsOn : [];

  const targetKey = strategy.normaliseLookupKey(rawKey);
  if (!targetKey) return null;

  const column = strategy.columns.find((c) => c.key === targetKey);
  if (!column) return null;

  const students = dataset?.students || [];
  const questions = dataset?.questions || [];
  const answers = dataset?.answers || [];

  const studentIds = new Set(students.map((s) => s.id));
  const questionById = new Map(questions.map((q) => [q.id, q]));

  // Answers attributed to this topic/concept
  const matchingAnswers = answers.filter((ans) => {
    if (!studentIds.has(ans.student_id) || !questionById.has(ans.question_id)) return false;
    const ansKey = ans.analysed
      ? strategy.keyOfUsableAnswer(ans)
      : strategy.keyOfPendingAnswer(ans);
    return ansKey === targetKey;
  });

  // Questions directly tagged with this topic/concept + any questions whose answers attributed here
  const taggedQuestions = questions.filter((q) => strategy.keyOfQuestion(q) === targetKey);
  const relevantQuestionMap = new Map(taggedQuestions.map((q) => [q.id, q]));
  for (const ans of matchingAnswers) {
    const q = questionById.get(ans.question_id);
    if (q && !relevantQuestionMap.has(q.id)) {
      relevantQuestionMap.set(q.id, q);
    }
  }
  const relevantQuestions = [...relevantQuestionMap.values()];

  // Per-question usable stats (scoped to answers attributed to this column)
  const questionStats = new Map(
    relevantQuestions.map((q) => [q.id, { attempts: 0, correct: 0 }])
  );
  let totalAttempts = 0;
  let totalCorrect = 0;

  for (const ans of matchingAnswers) {
    if (!ans.analysed) continue;
    totalAttempts += 1;
    const qStat = questionStats.get(ans.question_id);
    if (qStat) qStat.attempts += 1;
    if (ans.is_correct === true) {
      totalCorrect += 1;
      if (qStat) qStat.correct += 1;
    }
  }

  // Per-student cells for this column, weakest first, no-data last
  const cellsByStudent = computeStudentTopicCells(dataset, { strategy });
  let studentsAttempted = 0;

  const studentRows = students
    .map((student) => {
      const cell = cellsByStudent[student.id]?.[targetKey] || makeEmptyCell();
      if (cell.attempts > 0) {
        studentsAttempted += 1;
      }
      return {
        id: student.id,
        full_name: student.full_name,
        attempts: cell.attempts,
        correct: cell.correct,
        pending: cell.pending,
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

  const questionRows = relevantQuestions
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

  const payload = {
    group_by: strategy.groupBy,
    topic: {
      key: targetKey,
      label: column.label,
      question_count: column.question_count,
    },
    summary: {
      attempts: totalAttempts,
      correct: totalCorrect,
      accuracy: totalAttempts > 0 ? totalCorrect / totalAttempts : null,
      students_attempted: studentsAttempted,
      students_total: students.length,
    },
    students: studentRows,
    common_gaps: computeCommonGaps(matchingAnswers, 5),
    questions: questionRows,
  };

  if (strategy.groupBy === 'concept') {
    payload.builds_on = buildsOn;
  }

  return payload;
}

/**
 * Ranks the top 3 weak topics/concepts for a class report using deterministic code-side scoring:
 *  - Guard rail 1: at least REPORT_MIN_CLASS_ANSWERS (5) usable analysed answers in class,
 *    otherwise returns `{ canGenerate: false, reason: 'insufficient_data', ... }`.
 *  - Eligible items: attempts >= REPORT_MIN_TOPIC_ATTEMPTS (3) AND accuracy < INSIGHT_THRESHOLDS.strong (0.8).
 *  - Priority = (1 - accuracy) * students_attempted.
 *  - Guard rail 2: if no item qualifies, returns `{ canGenerate: false, reason: 'no_significant_gaps', ... }`.
 *  - Privacy: returns ONLY canonical labels, aggregate numbers, and grouped root_gap strings
 *    (no student names, student IDs, raw answers, or teacher_report text).
 *
 * @param {Object} dataset
 * @param {Object} [options]
 * @param {'topic'|'concept'} [options.groupBy='topic']
 * @returns {Object}
 */
export function prepareReportCandidates(dataset, options = {}) {
  const groupBy = options.groupBy === 'concept' ? 'concept' : 'topic';
  const strategy = options.strategy ?? createGroupingStrategy(dataset, groupBy);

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

  const ranked = rankWeakColumns(dataset, { strategy });

  if (ranked.length === 0) {
    return {
      canGenerate: false,
      reason: 'no_significant_gaps',
      based_on,
      candidates: [],
    };
  }

  const candidates = ranked.map((item, idx) => ({
    rank: idx + 1,
    topic_key: item.key,
    topic: item.label,
    students_attempted: item.students_attempted,
    evidence: {
      accuracy: item.accuracy,
      attempts: item.attempts,
      students_affected: item.students_struggling,
    },
    root_gaps: item.root_gaps,
  }));

  return {
    canGenerate: true,
    reason: null,
    based_on,
    candidates,
  };
}

/**
 * Builds up to 8 lowest-accuracy anonymous student records ("Student 1" .. "Student 8")
 * for AI check-in recommendations, along with a deterministic server-side
 * `label -> student_id` map.
 *
 * PRIVACY: `anonymousStudents` contains ONLY anonymous labels, accuracy_percent,
 * usable-attempt count, and weakest two column labels — NEVER student names,
 * emails, UUIDs, or raw answers.
 *
 * @param {Object} dataset
 * @param {Object} [options]
 * @param {'topic'|'concept'} [options.groupBy='topic']
 * @returns {{
 *   anonymousStudents: Array<{ label: string, accuracy: number, accuracy_percent: number, attempts: number, weakest_columns: string[] }>,
 *   labelToStudentId: Record<string, string>
 * }}
 */
export function buildAnonymousCheckInCandidates(dataset, options = {}) {
  const groupBy = options.groupBy === 'concept' ? 'concept' : 'topic';
  const strategy = options.strategy ?? createGroupingStrategy(dataset, groupBy);

  const students = dataset?.students || [];
  const questions = dataset?.questions || [];
  const answers = dataset?.answers || [];

  const studentIds = new Set(students.map((s) => s.id));
  const questionIds = new Set(questions.map((q) => q.id));

  const usableByStudent = new Map();
  for (const ans of answers) {
    if (!ans.analysed) continue;
    if (!studentIds.has(ans.student_id) || !questionIds.has(ans.question_id)) continue;
    let stat = usableByStudent.get(ans.student_id);
    if (!stat) {
      stat = { attempts: 0, correct: 0 };
      usableByStudent.set(ans.student_id, stat);
    }
    stat.attempts += 1;
    if (ans.is_correct === true) stat.correct += 1;
  }

  const cellsByStudent = computeStudentTopicCells(dataset, { strategy });
  const labelByKey = new Map(strategy.columns.map((c) => [c.key, c.label]));

  const ranked = [];
  for (const student of students) {
    const stat = usableByStudent.get(student.id);
    if (!stat || stat.attempts === 0) continue;

    const accuracy = stat.correct / stat.attempts;
    const studentCells = cellsByStudent[student.id] || {};
    const weakestColumns = Object.entries(studentCells)
      .filter(([, cell]) => cell && cell.attempts > 0 && cell.accuracy !== null)
      .sort((a, b) => {
        if (a[1].accuracy !== b[1].accuracy) return a[1].accuracy - b[1].accuracy;
        const labelA = labelByKey.get(a[0]) ?? a[0];
        const labelB = labelByKey.get(b[0]) ?? b[0];
        return labelA.localeCompare(labelB);
      })
      .slice(0, 2)
      .map(([key]) => labelByKey.get(key) ?? key);

    ranked.push({
      student_id: student.id,
      accuracy,
      attempts: stat.attempts,
      weakest_columns: weakestColumns,
    });
  }

  ranked.sort(
    (a, b) =>
      a.accuracy - b.accuracy ||
      b.attempts - a.attempts ||
      String(a.student_id).localeCompare(String(b.student_id))
  );

  const selected = ranked.slice(0, REPORT_MAX_CHECKIN_CANDIDATES);
  const anonymousStudents = [];
  const labelToStudentId = {};

  selected.forEach((item, idx) => {
    const label = `Student ${idx + 1}`;
    labelToStudentId[label] = item.student_id;
    anonymousStudents.push({
      label,
      accuracy: item.accuracy,
      accuracy_percent: Math.round(item.accuracy * 100),
      attempts: item.attempts,
      weakest_columns: item.weakest_columns,
    });
  });

  return { anonymousStudents, labelToStudentId };
}
