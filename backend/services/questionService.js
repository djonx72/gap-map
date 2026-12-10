import supabaseAdmin from '../lib/supabaseAdmin.js';
import { verifyStudentEnrollment } from './classService.js';
import { resolveConceptSubject } from './conceptService.js';

export const verifyClassOwnership = async (classId, teacherId) => {
  const { data, error } = await supabaseAdmin
    .from('classes')
    .select('id')
    .eq('id', classId)
    .eq('teacher_id', teacherId)
    .single();

  if (error || !data) {
    if (error && error.code !== 'PGRST116') {
      console.error('[questionService.verifyClassOwnership] DB error:', error);
      const err = new Error('Something went wrong.');
      err.statusCode = 500;
      err.publicMessage = 'Something went wrong. Please try again.';
      throw err;
    }
    const err = new Error('You do not have access to this class.');
    err.statusCode = 403;
    err.publicMessage = 'You do not have access to this class.';
    throw err;
  }
  return true;
};

export const createQuestion = async (teacherId, classId, questionData) => {
  await verifyClassOwnership(classId, teacherId);

  const { topic, type, difficulty, content, correct_answer, options, explanation, concept_id } = questionData;

  let resolvedConceptName = null;
  if (concept_id) {
    const { data: cls, error: classErr } = await supabaseAdmin
      .from('classes')
      .select('id, subject')
      .eq('id', classId)
      .maybeSingle();

    if (classErr || !cls) {
      console.error('[questionService.createQuestion] class lookup error:', classErr);
      const err = new Error('Failed to load class subject.');
      err.statusCode = 500;
      err.publicMessage = 'Failed to create question. Please try again.';
      throw err;
    }

    const resolvedSubject = await resolveConceptSubject(cls.subject);
    if (!resolvedSubject) {
      const err = new Error("Class subject has no concept list.");
      err.statusCode = 400;
      err.publicMessage = "This class's subject has no concept list.";
      throw err;
    }

    const { data: conceptRow, error: conceptErr } = await supabaseAdmin
      .from('concepts')
      .select('id, subject, name')
      .eq('id', concept_id)
      .maybeSingle();

    if (conceptErr) {
      console.error('[questionService.createQuestion] concept lookup error:', conceptErr);
      const err = new Error('Failed to verify concept.');
      err.statusCode = 500;
      err.publicMessage = 'Failed to create question. Please try again.';
      throw err;
    }

    if (!conceptRow) {
      const err = new Error('Concept not found.');
      err.statusCode = 400;
      err.publicMessage = 'Selected concept was not found.';
      throw err;
    }

    if (conceptRow.subject !== resolvedSubject) {
      const err = new Error('Concept subject mismatch.');
      err.statusCode = 400;
      err.publicMessage = 'Selected concept does not belong to this class subject.';
      throw err;
    }

    resolvedConceptName = conceptRow.name;
  }

  const { data, error } = await supabaseAdmin
    .from('questions')
    .insert([{
      class_id: classId,
      teacher_id: teacherId,
      topic,
      type,
      difficulty,
      content,
      correct_answer,
      options: type === 'mcq' ? options : null,
      explanation: explanation ?? null,
      concept_id: concept_id ?? null,
    }])
    .select()
    .single();

  if (error) {
    console.error('[questionService.createQuestion] DB error:', error);
    const err = new Error('Failed to create question.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to create question. Please try again.';
    throw err;
  }

  return {
    ...data,
    concept_name: resolvedConceptName,
  };
};

export const getClassQuestions = async (classId, userId) => {
  await verifyClassOwnership(classId, userId);

  const { data, error } = await supabaseAdmin
    .from('questions')
    .select('id, class_id, teacher_id, topic, type, difficulty, content, correct_answer, options, explanation, concept_id, created_at')
    .eq('class_id', classId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('[questionService.getClassQuestions] DB error:', error);
    const err = new Error('Failed to fetch questions.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to fetch questions. Please try again.';
    throw err;
  }

  const rows = data || [];
  const conceptIds = [...new Set(rows.map((q) => q.concept_id).filter(Boolean))];
  const conceptNameById = new Map();

  if (conceptIds.length > 0) {
    const { data: concepts, error: conceptsErr } = await supabaseAdmin
      .from('concepts')
      .select('id, name')
      .in('id', conceptIds);

    if (conceptsErr) {
      console.error('[questionService.getClassQuestions] concepts DB error:', conceptsErr);
      const err = new Error('Failed to fetch concepts.');
      err.statusCode = 500;
      err.publicMessage = 'Failed to fetch questions. Please try again.';
      throw err;
    }

    for (const c of concepts || []) {
      conceptNameById.set(c.id, c.name);
    }
  }

  return rows.map((q) => ({
    ...q,
    concept_name: q.concept_id ? (conceptNameById.get(q.concept_id) ?? null) : null,
  }));
};

/**
 * @deprecated Use GET /quizzes/:id/take (quizService.getQuizForTaking) instead.
 * Restricted to questions belonging to at least one published quiz of the class
 * so draft-only or unassigned questions can never leak.
 */
export const getQuizQuestions = async (classId, studentId) => {
  await verifyStudentEnrollment(classId, studentId);

  const { data: publishedQuizzes, error: quizzesError } = await supabaseAdmin
    .from('quizzes')
    .select('id')
    .eq('class_id', classId)
    .eq('status', 'published');

  if (quizzesError) {
    console.error('[questionService.getQuizQuestions] quizzes DB error:', quizzesError);
    const err = new Error('Failed to fetch quiz questions.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to fetch quiz questions. Please try again.';
    throw err;
  }

  if (!publishedQuizzes || publishedQuizzes.length === 0) {
    return [];
  }

  const publishedQuizIds = publishedQuizzes.map((q) => q.id);
  const { data: links, error: linksError } = await supabaseAdmin
    .from('quiz_questions')
    .select('question_id')
    .in('quiz_id', publishedQuizIds);

  if (linksError) {
    console.error('[questionService.getQuizQuestions] quiz_questions DB error:', linksError);
    const err = new Error('Failed to fetch quiz questions.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to fetch quiz questions. Please try again.';
    throw err;
  }

  const publishedQuestionIds = [...new Set((links || []).map((l) => l.question_id))];
  if (publishedQuestionIds.length === 0) {
    return [];
  }

  const { data, error } = await supabaseAdmin
    .from('questions')
    .select('id, topic, type, difficulty, content, options')
    .eq('class_id', classId)
    .in('id', publishedQuestionIds)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('[questionService.getQuizQuestions] DB error:', error);
    const err = new Error('Failed to fetch quiz questions.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to fetch quiz questions. Please try again.';
    throw err;
  }

  return data || [];
};
