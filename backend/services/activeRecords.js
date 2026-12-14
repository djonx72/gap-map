/**
 * activeRecords.js — Single source of truth for GapMap soft-delete semantics.
 *
 * CANONICAL SOFT-DELETE SEMANTICS (migration 0011_soft_delete.sql):
 * - A `class` is active iff `classes.deleted_at IS NULL`.
 * - A `question` is active iff `questions.deleted_at IS NULL` AND its parent class is active.
 * - A `quiz` is active iff `quizzes.deleted_at IS NULL` AND its parent class is active.
 * - A student's quiz total, completion, status, results, analytics, summaries, roster,
 *   browse, join, take, and submit operate strictly on active rows.
 * - Hidden rows can never be fetched by ID (they return the same generic 404 as "not found",
 *   or 403 on teacher ownership guards where unknown classes already return 403).
 * - The `class_code` of a soft-deleted class cannot be joined (generic 404 matching unknown
 *   codes) and stays reserved (never re-issued by `generateUniqueClassCode`).
 * - Background analysis worker: any job whose submission's question, quiz, or class is
 *   soft-deleted is marked `status = 'failed'`, `last_error = 'source_deleted'` without
 *   calling the AI.
 *
 * Use these helpers across services, workers, and scripts instead of scattering raw
 * `.is('deleted_at', null)` filters.
 */
import supabaseAdmin from '../lib/supabaseAdmin.js';

export const activeClassesQuery = (selectCols, db = supabaseAdmin) =>
  db.from('classes').select(selectCols).is('deleted_at', null);

export const activeQuestionsQuery = (selectCols, db = supabaseAdmin) =>
  db.from('questions').select(selectCols).is('deleted_at', null);

export const activeQuizzesQuery = (selectCols, db = supabaseAdmin) =>
  db.from('quizzes').select(selectCols).is('deleted_at', null);

/**
 * Fetches a single active class by ID (`deleted_at IS NULL`).
 * Returns `{ data: row|null, error }`.
 */
export const getActiveClassById = async (
  classId,
  selectCols = 'id, name, subject, teacher_id, class_code, school_id, created_at',
  db = supabaseAdmin
) => {
  return activeClassesQuery(selectCols, db).eq('id', classId).maybeSingle();
};

/**
 * Fetches a single active class by normalised `class_code` (`deleted_at IS NULL`).
 * Note: `generateUniqueClassCode` intentionally checks ALL classes (including deleted)
 * so deleted class codes stay reserved.
 */
export const getActiveClassByCode = async (
  normalizedCode,
  selectCols = 'id, name, subject, teacher_id, class_code, school_id, created_at',
  db = supabaseAdmin
) => {
  return activeClassesQuery(selectCols, db).eq('class_code', normalizedCode).maybeSingle();
};

/**
 * Fetches an active quiz AND verifies its parent class is also active.
 * Returns `{ quiz: row|null, cls: row|null, error }`.
 * If either the quiz or its parent class is missing or soft-deleted, returns
 * `{ quiz: null, cls: null, error: null }`.
 */
export const getActiveQuizWithClass = async (
  quizId,
  {
    quizSelect = 'id, class_id, title, status, due_at, created_at',
    classSelect = 'id, subject',
  } = {},
  db = supabaseAdmin
) => {
  const { data: quiz, error: quizError } = await activeQuizzesQuery(quizSelect, db)
    .eq('id', quizId)
    .maybeSingle();

  if (quizError) {
    return { quiz: null, cls: null, error: quizError };
  }
  if (!quiz) {
    return { quiz: null, cls: null, error: null };
  }

  const { data: cls, error: classError } = await getActiveClassById(
    quiz.class_id,
    classSelect,
    db
  );

  if (classError) {
    return { quiz: null, cls: null, error: classError };
  }
  if (!cls) {
    return { quiz: null, cls: null, error: null };
  }

  return { quiz, cls, error: null };
};

/**
 * Fetches an active quiz by ID (requiring both `quizzes.deleted_at IS NULL` and
 * `classes.deleted_at IS NULL`). Returns `{ data: quiz|null, error }`.
 */
export const getActiveQuizById = async (
  quizId,
  selectCols = 'id, class_id, title, status, due_at, created_at',
  db = supabaseAdmin
) => {
  const { quiz, error } = await getActiveQuizWithClass(
    quizId,
    { quizSelect: selectCols, classSelect: 'id' },
    db
  );
  return { data: quiz, error };
};

/**
 * Fetches a single active question by ID (requiring `questions.deleted_at IS NULL`
 * and its parent class to be active). Returns `{ data: question|null, error }`.
 */
export const getActiveQuestionById = async (
  questionId,
  selectCols = 'id, class_id',
  db = supabaseAdmin
) => {
  const cols = selectCols.includes('class_id') ? selectCols : `${selectCols}, class_id`;
  const { data: question, error: qError } = await activeQuestionsQuery(cols, db)
    .eq('id', questionId)
    .maybeSingle();

  if (qError || !question) {
    return { data: null, error: qError || null };
  }

  const { data: cls, error: cError } = await getActiveClassById(question.class_id, 'id', db);
  if (cError || !cls) {
    return { data: null, error: cError || null };
  }

  return { data: question, error: null };
};

/**
 * Given a list of question IDs (typically from `quiz_questions` of an already-verified
 * active quiz/class), returns `{ activeIds: Set<string>, error }` containing only IDs
 * whose `questions.deleted_at IS NULL`.
 */
export const filterActiveQuestionIds = async (questionIds, db = supabaseAdmin) => {
  const uniqueIds = [...new Set((questionIds || []).filter(Boolean))];
  if (uniqueIds.length === 0) {
    return { activeIds: new Set(), error: null };
  }

  const { data, error } = await activeQuestionsQuery('id', db).in('id', uniqueIds);
  if (error) {
    return { activeIds: new Set(), error };
  }

  return {
    activeIds: new Set((data || []).map((row) => row.id)),
    error: null,
  };
};
