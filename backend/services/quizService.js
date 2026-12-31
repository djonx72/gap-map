import { attemptState } from './quizAttempts.js';
import supabaseAdmin from '../lib/supabaseAdmin.js';
import { verifyClassOwnership } from './questionService.js';
import { verifyStudentEnrollment } from './classService.js';
import { isUsableAnalysis } from './insightsCalculations.js';
import {
  activeQuestionsQuery,
  activeQuizzesQuery,
  filterActiveQuestionIds,
  getActiveQuestionById,
  getActiveQuizById,
} from './activeRecords.js';

const ALLOWED_TRANSITIONS = {
  draft: new Set(['published']),
  published: new Set(['closed']),
  closed: new Set(['published']),
};

const makeError = (statusCode, publicMessage, internalMessage) => {
  const err = new Error(internalMessage || publicMessage);
  err.statusCode = statusCode;
  err.publicMessage = publicMessage;
  return err;
};

const fetchQuizByIdOr404 = async (quizId, context) => {
  const { data: quiz, error } = await getActiveQuizById(
    quizId,
    'id, class_id, title, status, due_at, created_at, max_attempts, show_correct_after, followups_enabled'
  );

  if (error) {
    console.error(`[quizService.${context}] DB error:`, error);
    throw makeError(500, 'Something went wrong. Please try again.', 'Failed to fetch quiz.');
  }

  if (!quiz) {
    throw makeError(404, 'Quiz not found.');
  }

  return quiz;
};

export const createQuiz = async (teacherId, classId, title, dueAt = null, settings = {}) => {
  await verifyClassOwnership(classId, teacherId);

  const { data, error } = await supabaseAdmin
    .from('quizzes')
    .insert([{
      class_id: classId,
      title,
      status: 'draft',
      due_at: dueAt ?? null,
      max_attempts: settings.max_attempts ?? 1,
      show_correct_after: settings.show_correct_after ?? 'closed',
      followups_enabled: settings.followups_enabled ?? true,
    }])
    .select('id, class_id, title, status, due_at, created_at, max_attempts, show_correct_after, followups_enabled')
    .single();

  if (error) {
    console.error('[quizService.createQuiz] DB error:', error);
    throw makeError(500, 'Failed to create quiz. Please try again.', 'Failed to create quiz.');
  }

  return { ...data, question_count: 0 };
};

export const listQuizzesForTeacher = async (classId, teacherId) => {
  await verifyClassOwnership(classId, teacherId);

  const { data: quizzes, error: quizzesError } = await activeQuizzesQuery(
    'id, class_id, title, status, due_at, created_at, max_attempts, show_correct_after, followups_enabled'
  )
    .eq('class_id', classId)
    .order('created_at', { ascending: true });

  if (quizzesError) {
    console.error('[quizService.listQuizzesForTeacher] quizzes DB error:', quizzesError);
    throw makeError(500, 'Failed to load quizzes. Please try again.', 'Failed to load quizzes.');
  }

  if (!quizzes || quizzes.length === 0) {
    return [];
  }

  const quizIds = quizzes.map((q) => q.id);
  const { data: links, error: linksError } = await supabaseAdmin
    .from('quiz_questions')
    .select('quiz_id, question_id')
    .in('quiz_id', quizIds);

  if (linksError) {
    console.error('[quizService.listQuizzesForTeacher] quiz_questions DB error:', linksError);
    throw makeError(500, 'Failed to load quizzes. Please try again.', 'Failed to load quiz questions.');
  }

  const { activeIds: activeQuestionIds, error: activeQErr } = await filterActiveQuestionIds(
    (links || []).map((row) => row.question_id)
  );
  if (activeQErr) {
    console.error('[quizService.listQuizzesForTeacher] questions DB error:', activeQErr);
    throw makeError(500, 'Failed to load quizzes. Please try again.', 'Failed to load active questions.');
  }

  const countByQuizId = new Map();
  for (const row of links || []) {
    if (!activeQuestionIds.has(row.question_id)) continue;
    countByQuizId.set(row.quiz_id, (countByQuizId.get(row.quiz_id) || 0) + 1);
  }

  return quizzes.map((q) => ({
    ...q,
    question_count: countByQuizId.get(q.id) || 0,
  }));
};

export const listQuizzesForStudent = async (classId, studentId) => {
  await verifyStudentEnrollment(classId, studentId);

  const { data: quizzes, error: quizzesError } = await activeQuizzesQuery(
    'id, title, status, due_at, created_at, max_attempts, show_correct_after'
  )
    .eq('class_id', classId)
    .in('status', ['published', 'closed'])
    .order('created_at', { ascending: true });

  if (quizzesError) {
    console.error('[quizService.listQuizzesForStudent] quizzes DB error:', quizzesError);
    throw makeError(500, 'Failed to load quizzes. Please try again.', 'Failed to load quizzes.');
  }

  if (!quizzes || quizzes.length === 0) {
    return [];
  }

  const quizIds = quizzes.map((q) => q.id);

  const [linksRes, subsRes] = await Promise.all([
    supabaseAdmin
      .from('quiz_questions')
      .select('quiz_id, question_id')
      .in('quiz_id', quizIds),
    supabaseAdmin
      .from('submissions')
      .select('id, quiz_id, question_id, attempt_number')
      .eq('student_id', studentId)
      .in('quiz_id', quizIds),
  ]);

  if (linksRes.error) {
    console.error('[quizService.listQuizzesForStudent] quiz_questions DB error:', linksRes.error);
    throw makeError(500, 'Failed to load quizzes. Please try again.', 'Failed to load quiz questions.');
  }
  if (subsRes.error) {
    console.error('[quizService.listQuizzesForStudent] submissions DB error:', subsRes.error);
    throw makeError(500, 'Failed to load quizzes. Please try again.', 'Failed to load submissions.');
  }

  const { activeIds: activeQuestionIds, error: activeQErr } = await filterActiveQuestionIds(
    (linksRes.data || []).map((row) => row.question_id)
  );
  if (activeQErr) {
    console.error('[quizService.listQuizzesForStudent] questions DB error:', activeQErr);
    throw makeError(500, 'Failed to load quizzes. Please try again.', 'Failed to load active questions.');
  }

  const questionCountByQuizId = new Map();
  const activeQuestionKeysByQuiz = new Set();
  for (const row of linksRes.data || []) {
    if (!activeQuestionIds.has(row.question_id)) continue;
    questionCountByQuizId.set(row.quiz_id, (questionCountByQuizId.get(row.quiz_id) || 0) + 1);
    activeQuestionKeysByQuiz.add(`${row.quiz_id}::${row.question_id}`);
  }

  // Only count submissions belonging to active questions currently in the quiz
  const submissions = (subsRes.data || []).filter((s) =>
    activeQuestionKeysByQuiz.has(`${s.quiz_id}::${s.question_id}`)
  );
  const rowsByQuiz = new Map();
  for (const row of submissions) {
    if (!rowsByQuiz.has(row.quiz_id)) rowsByQuiz.set(row.quiz_id, []);
    rowsByQuiz.get(row.quiz_id).push(row);
  }
  const states = new Map(quizzes.map(quiz => [
    quiz.id, attemptState(rowsByQuiz.get(quiz.id) || [], questionCountByQuizId.get(quiz.id) || 0, quiz),
  ]));
  // Progress counts describe the latest attempt.
  const latestSubmissions = submissions.filter(row =>
    (row.attempt_number ?? 1) === states.get(row.quiz_id)?.latest
  );
  const analyzedSubIds = new Set();
  const jobBySubId = new Map();

  if (latestSubmissions.length > 0) {
    const subIds = latestSubmissions.map((s) => s.id);
    const [analysesRes, jobsRes] = await Promise.all([
      supabaseAdmin
        .from('ai_analyses')
        .select('submission_id, root_gap, confidence_score')
        .in('submission_id', subIds),
      supabaseAdmin
        .from('analysis_jobs')
        .select('submission_id, status')
        .in('submission_id', subIds),
    ]);

    if (analysesRes.error) {
      console.error('[quizService.listQuizzesForStudent] ai_analyses DB error:', analysesRes.error);
      throw makeError(500, 'Failed to load quizzes. Please try again.', 'Failed to load analyses.');
    }

    if (jobsRes.error) {
      console.error('[quizService.listQuizzesForStudent] analysis_jobs DB error:', jobsRes.error);
      throw makeError(500, 'Failed to load quizzes. Please try again.', 'Failed to load analysis jobs.');
    }

    for (const a of analysesRes.data || []) {
      if (isUsableAnalysis(a)) {
        analyzedSubIds.add(a.submission_id);
      }
    }
    for (const j of jobsRes.data || []) {
      jobBySubId.set(j.submission_id, j);
    }
  }

  const answeredCountByQuizId = new Map();
  const submittedCountByQuizId = new Map();
  const pendingCountByQuizId = new Map();
  for (const sub of latestSubmissions) {
    submittedCountByQuizId.set(sub.quiz_id, (submittedCountByQuizId.get(sub.quiz_id) || 0) + 1);
    const job = jobBySubId.get(sub.id);
    if (job) {
      if (job.status === 'pending' || job.status === 'processing') {
        pendingCountByQuizId.set(sub.quiz_id, (pendingCountByQuizId.get(sub.quiz_id) || 0) + 1);
      } else if (job.status === 'done' || analyzedSubIds.has(sub.id)) {
        answeredCountByQuizId.set(sub.quiz_id, (answeredCountByQuizId.get(sub.quiz_id) || 0) + 1);
      }
    } else if (analyzedSubIds.has(sub.id)) {
      answeredCountByQuizId.set(sub.quiz_id, (answeredCountByQuizId.get(sub.quiz_id) || 0) + 1);
    }
  }

  return quizzes.map((q) => {
    const question_count = questionCountByQuizId.get(q.id) || 0;
    const answered_count = answeredCountByQuizId.get(q.id) || 0;
    const submitted_count = submittedCountByQuizId.get(q.id) || 0;
    const pending_count = pendingCountByQuizId.get(q.id) || 0;
    return {
      id: q.id,
      title: q.title,
      status: q.status,
      due_at: q.due_at,
      max_attempts: states.get(q.id).meta.max_attempts,
      attempts_used: states.get(q.id).meta.attempts_used,
      can_retake: states.get(q.id).meta.can_retake,
      question_count,
      answered_count,
      submitted_count,
      pending_count,
      completed: submitted_count > 0 && pending_count === 0 && (answered_count >= question_count || submitted_count >= question_count),
    };
  });
};

export const getQuizForTeacher = async (quizId, teacherId) => {
  const quiz = await fetchQuizByIdOr404(quizId, 'getQuizForTeacher');
  await verifyClassOwnership(quiz.class_id, teacherId);

  const { data: links, error: linksError } = await supabaseAdmin
    .from('quiz_questions')
    .select('question_id, position')
    .eq('quiz_id', quizId)
    .order('position', { ascending: true });

  if (linksError) {
    console.error('[quizService.getQuizForTeacher] quiz_questions DB error:', linksError);
    throw makeError(500, 'Failed to load quiz. Please try again.', 'Failed to load quiz questions.');
  }

  if (!links || links.length === 0) {
    return { ...quiz, questions: [] };
  }

  const questionIds = links.map((l) => l.question_id);
  const { data: questions, error: questionsError } = await activeQuestionsQuery(
    'id, class_id, teacher_id, topic, type, difficulty, content, correct_answer, options, explanation, concept_id, created_at'
  ).in('id', questionIds);

  if (questionsError) {
    console.error('[quizService.getQuizForTeacher] questions DB error:', questionsError);
    throw makeError(500, 'Failed to load quiz. Please try again.', 'Failed to load questions.');
  }

  const conceptIds = [...new Set((questions || []).map((q) => q.concept_id).filter(Boolean))];
  const conceptNameById = new Map();
  if (conceptIds.length > 0) {
    const { data: concepts, error: conceptsErr } = await supabaseAdmin
      .from('concepts')
      .select('id, name')
      .in('id', conceptIds);

    if (conceptsErr) {
      console.error('[quizService.getQuizForTeacher] concepts DB error:', conceptsErr);
      throw makeError(500, 'Failed to load quiz. Please try again.', 'Failed to load concepts.');
    }

    for (const c of concepts || []) {
      conceptNameById.set(c.id, c.name);
    }
  }

  const questionById = new Map((questions || []).map((q) => [q.id, q]));
  const orderedQuestions = links
    .map((link) => {
      const q = questionById.get(link.question_id);
      if (!q) return null;
      return {
        ...q,
        concept_name: q.concept_id ? (conceptNameById.get(q.concept_id) ?? null) : null,
        position: link.position,
      };
    })
    .filter(Boolean);

  return { ...quiz, questions: orderedQuestions };
};

export const updateQuiz = async (quizId, teacherId, patch) => {
  const quiz = await fetchQuizByIdOr404(quizId, 'updateQuiz');
  await verifyClassOwnership(quiz.class_id, teacherId);

  const updates = {};

  if (Object.prototype.hasOwnProperty.call(patch, 'title')) {
    updates.title = patch.title;
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'due_at')) {
    updates.due_at = patch.due_at;
  }

  for (const field of ['max_attempts', 'show_correct_after']) {
    if (Object.prototype.hasOwnProperty.call(patch, field)) updates[field] = patch[field];
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'status') && patch.status !== quiz.status) {
    const allowed = ALLOWED_TRANSITIONS[quiz.status];
    if (!allowed || !allowed.has(patch.status)) {
      throw makeError(
        409,
        `Cannot change quiz status from ${quiz.status} to ${patch.status}.`
      );
    }

    if (quiz.status === 'draft' && patch.status === 'published') {
      const { data: links, error: linksError } = await supabaseAdmin
        .from('quiz_questions')
        .select('question_id')
        .eq('quiz_id', quizId);

      if (linksError) {
        console.error('[quizService.updateQuiz] quiz_questions check DB error:', linksError);
        throw makeError(500, 'Failed to update quiz. Please try again.', 'Failed to verify quiz questions.');
      }

      const { activeIds, error: activeErr } = await filterActiveQuestionIds(
        (links || []).map((l) => l.question_id)
      );
      if (activeErr) {
        console.error('[quizService.updateQuiz] active questions check DB error:', activeErr);
        throw makeError(500, 'Failed to update quiz. Please try again.', 'Failed to verify quiz questions.');
      }

      if (activeIds.size === 0) {
        throw makeError(400, 'Add at least one question before publishing this quiz.');
      }
    }

    updates.status = patch.status;
  }

  if (Object.keys(updates).length === 0) {
    return quiz;
  }

  const { data: updated, error: updateError } = await supabaseAdmin
    .from('quizzes')
    .update(updates)
    .eq('id', quizId)
    .select('id, class_id, title, status, due_at, created_at, max_attempts, show_correct_after')
    .single();

  if (updateError) {
    console.error('[quizService.updateQuiz] DB update error:', updateError);
    throw makeError(500, 'Failed to update quiz. Please try again.', 'Failed to update quiz.');
  }

  return updated;
};

export const addQuestionToQuiz = async (quizId, teacherId, questionId) => {
  const quiz = await fetchQuizByIdOr404(quizId, 'addQuestionToQuiz');
  await verifyClassOwnership(quiz.class_id, teacherId);

  if (quiz.status !== 'draft') {
    throw makeError(409, "Published quizzes can't be edited.");
  }

  const { data: question, error: questionError } = await getActiveQuestionById(
    questionId,
    'id, class_id'
  );

  if (questionError) {
    console.error('[quizService.addQuestionToQuiz] question DB error:', questionError);
    throw makeError(500, 'Failed to add question to quiz. Please try again.');
  }

  if (!question || question.class_id !== quiz.class_id) {
    throw makeError(400, 'Question does not belong to this class.');
  }

  const { data: existingLinks, error: linksError } = await supabaseAdmin
    .from('quiz_questions')
    .select('question_id, position')
    .eq('quiz_id', quizId);

  if (linksError) {
    console.error('[quizService.addQuestionToQuiz] quiz_questions DB error:', linksError);
    throw makeError(500, 'Failed to add question to quiz. Please try again.');
  }

  if ((existingLinks || []).some((l) => l.question_id === questionId)) {
    throw makeError(409, 'Question is already in this quiz.');
  }

  const maxPos = (existingLinks || []).reduce(
    (max, row) => (typeof row.position === 'number' && row.position > max ? row.position : max),
    0
  );
  const nextPosition = maxPos + 1;

  const { data: inserted, error: insertError } = await supabaseAdmin
    .from('quiz_questions')
    .insert([{
      quiz_id: quizId,
      question_id: questionId,
      position: nextPosition,
    }])
    .select('quiz_id, question_id, position, created_at')
    .single();

  if (insertError) {
    if (insertError.code === '23505') {
      throw makeError(409, 'Question is already in this quiz.');
    }
    console.error('[quizService.addQuestionToQuiz] DB insert error:', insertError);
    throw makeError(500, 'Failed to add question to quiz. Please try again.');
  }

  return inserted;
};

export const removeQuestionFromQuiz = async (quizId, teacherId, questionId) => {
  const quiz = await fetchQuizByIdOr404(quizId, 'removeQuestionFromQuiz');
  await verifyClassOwnership(quiz.class_id, teacherId);

  if (quiz.status !== 'draft') {
    throw makeError(409, "Published quizzes can't be edited.");
  }

  const { data: deleted, error: deleteError } = await supabaseAdmin
    .from('quiz_questions')
    .delete()
    .eq('quiz_id', quizId)
    .eq('question_id', questionId)
    .select('question_id');

  if (deleteError) {
    console.error('[quizService.removeQuestionFromQuiz] DB delete error:', deleteError);
    throw makeError(500, 'Failed to remove question from quiz. Please try again.');
  }

  if (!deleted || deleted.length === 0) {
    throw makeError(404, 'Question is not in this quiz.');
  }

  return { removed: true, question_id: questionId };
};

export const getQuizForTaking = async (quizId, studentId) => {
  const { data: quiz, error: quizError } = await getActiveQuizById(
    quizId,
    'id, class_id, title, status, due_at, max_attempts, show_correct_after'
  );

  if (quizError) {
    console.error('[quizService.getQuizForTaking] quiz DB error:', quizError);
    throw makeError(500, 'Failed to load quiz. Please try again.');
  }

  // Unknown, soft-deleted (quiz or class), or draft quiz: return identical 404
  if (!quiz || quiz.status === 'draft') {
    throw makeError(404, 'Quiz not found.');
  }

  // Check enrollment; non-enrolled students get the SAME 404 to prevent quiz probing
  const { data: enrollment, error: enrollmentError } = await supabaseAdmin
    .from('class_enrollments')
    .select('id')
    .eq('class_id', quiz.class_id)
    .eq('student_id', studentId)
    .maybeSingle();

  if (enrollmentError) {
    console.error('[quizService.getQuizForTaking] enrollment DB error:', enrollmentError);
    throw makeError(500, 'Failed to load quiz. Please try again.');
  }

  if (!enrollment) {
    throw makeError(404, 'Quiz not found.');
  }

  if (quiz.status === 'closed') {
    throw makeError(403, 'This quiz is closed.');
  }

  const { data: links, error: linksError } = await supabaseAdmin
    .from('quiz_questions')
    .select('question_id, position')
    .eq('quiz_id', quizId)
    .order('position', { ascending: true });

  if (linksError) {
    console.error('[quizService.getQuizForTaking] quiz_questions DB error:', linksError);
    throw makeError(500, 'Failed to load quiz questions. Please try again.');
  }

  const { data: previous, error: previousError } = await supabaseAdmin
    .from('submissions').select('question_id, attempt_number')
    .eq('student_id', studentId).eq('quiz_id', quizId);
  if (previousError) throw makeError(500, 'Failed to load quiz attempts.');
  const quizMeta = {
    id: quiz.id,
    title: quiz.title,
    status: quiz.status,
    due_at: quiz.due_at,
  };

  const questionIds = (links || []).map((l) => l.question_id);
  // Strictly NEVER select correct_answer on student-facing endpoint; exclude soft-deleted questions
  const { data: questions, error: questionsError } = questionIds.length ? await activeQuestionsQuery(
    'id, topic, type, difficulty, content, options'
  ).in('id', questionIds) : { data: [], error: null };

  if (questionsError) {
    console.error('[quizService.getQuizForTaking] questions DB error:', questionsError);
    throw makeError(500, 'Failed to load quiz questions. Please try again.');
  }

  const questionById = new Map((questions || []).map((q) => [q.id, q]));
  const orderedQuestions = links
    .map((link) => questionById.get(link.question_id))
    .filter(Boolean);

  const activeIds = new Set(orderedQuestions.map(q => q.id));
  const state = attemptState((previous || []).filter(row => activeIds.has(row.question_id)), activeIds.size, quiz);
  if (state.allowedNext > (quiz.max_attempts ?? 1)) {
    throw makeError(409, 'No attempts left.');
  }
  return {
    quiz: quizMeta,
    ...state.meta,
    attempt_number: state.allowedNext,
    questions: orderedQuestions,
  };
};

/**
 * Soft-deletes an active quiz in any status (draft, published, or closed).
 * Submissions stay in the database but disappear from all views.
 */
export const softDeleteQuiz = async (quizId, teacherId) => {
  const quiz = await fetchQuizByIdOr404(quizId, 'softDeleteQuiz');
  await verifyClassOwnership(quiz.class_id, teacherId);

  const { error: deleteErr } = await supabaseAdmin
    .from('quizzes')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', quizId)
    .is('deleted_at', null);

  if (deleteErr) {
    console.error('[quizService.softDeleteQuiz] DB update error:', deleteErr);
    throw makeError(500, 'Failed to delete quiz. Please try again.', 'Failed to delete quiz.');
  }
};
