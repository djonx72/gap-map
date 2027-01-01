import supabaseAdmin from '../lib/supabaseAdmin.js';
import { verifyStudentEnrollment } from './classService.js';
import { resolveConceptSubject } from './conceptService.js';
import {
  activeClassesQuery,
  activeQuestionsQuery,
  activeQuizzesQuery,
  getActiveClassById,
  getActiveQuestionById,
} from './activeRecords.js';
import {
  QUESTION_LOCKED_WHEN_USED_FIELDS,
  validateCreateQuestionInput,
} from '../validators/questionValidators.js';
import { getProvider } from '../ai/providers/index.js';
import { PROMPT_VERSION } from '../ai/questionGeneration/buildGenerationPrompt.js';
import { generateQuestionDrafts } from '../ai/questionGeneration/generateQuestionDrafts.js';

export const verifyClassOwnership = async (classId, teacherId) => {
  const { data, error } = await activeClassesQuery('id')
    .eq('id', classId)
    .eq('teacher_id', teacherId)
    .maybeSingle();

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

async function validateAndResolveConceptForClass(classId, conceptId) {
  if (!conceptId) return null;

  const { data: cls, error: classErr } = await getActiveClassById(classId, 'id, subject, class_level, school_id');

  if (classErr || !cls) {
    console.error('[questionService.validateAndResolveConceptForClass] class lookup error:', classErr);
    const err = new Error('Failed to load class subject.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to save question. Please try again.';
    throw err;
  }

  const resolvedSubject = await resolveConceptSubject(cls.subject);
  if (!resolvedSubject) {
    const err = new Error('Class subject has no concept list.');
    err.statusCode = 400;
    err.publicMessage = "This class's subject has no concept list.";
    throw err;
  }

  const { data: conceptRow, error: conceptErr } = await supabaseAdmin
    .from('concepts')
    .select('id, subject, name, class_levels, school_id')
    .eq('id', conceptId)
    .maybeSingle();

  if (conceptErr) {
    console.error('[questionService.validateAndResolveConceptForClass] concept lookup error:', conceptErr);
    const err = new Error('Failed to verify concept.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to save question. Please try again.';
    throw err;
  }

  if (!conceptRow) {
    const err = new Error('Concept not found.');
    err.statusCode = 400;
    err.publicMessage = 'Selected concept was not found.';
    throw err;
  }

  if (conceptRow.subject !== resolvedSubject || (conceptRow.school_id && conceptRow.school_id !== cls.school_id)) {
    const err = new Error('Concept subject mismatch.');
    err.statusCode = 400;
    err.publicMessage = 'Selected concept does not belong to this class subject.';
    throw err;
  }

  if (cls.class_level && conceptRow.class_levels && !conceptRow.class_levels.includes(cls.class_level)) {
    const err = new Error('Concept level mismatch.');
    err.statusCode = 400;
    err.publicMessage = 'Selected concept does not apply to this class level.';
    throw err;
  }

  return conceptRow.name;
}

export const createQuestion = async (teacherId, classId, questionData) => {
  await verifyClassOwnership(classId, teacherId);

  const { topic, type, difficulty, content, correct_answer, options, explanation, concept_id } = questionData;
  const resolvedConceptName = await validateAndResolveConceptForClass(classId, concept_id);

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

  const { data, error } = await activeQuestionsQuery(
    'id, class_id, teacher_id, topic, type, difficulty, content, correct_answer, options, explanation, concept_id, ai_generated, generation_meta, created_at'
  )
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
    ai_generated: Boolean(q.ai_generated),
    check_status: q.generation_meta?.check_status ?? null,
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

  const { data: publishedQuizzes, error: quizzesError } = await activeQuizzesQuery('id')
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

  const { data, error } = await activeQuestionsQuery('id, topic, type, difficulty, content, options')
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

/**
 * Updates an active question with history-preserving rules:
 * - If the question has any submission (`hasSubmissions`) OR belongs to an active
 *   published/closed quiz (`isLive`), only `topic`, `content`, `difficulty`, and
 *   `explanation` may change. Attempting to modify `correct_answer`, `options`,
 *   `type`, or `concept_id` returns 409.
 * - Otherwise, full edits are allowed and re-validated through `validateCreateQuestionInput`.
 */
export const updateQuestion = async (questionId, teacherId, patch) => {
  const { data: existing, error: fetchErr } = await getActiveQuestionById(
    questionId,
    'id, class_id, teacher_id, topic, type, difficulty, content, correct_answer, options, explanation, concept_id, created_at'
  );

  if (fetchErr) {
    console.error('[questionService.updateQuestion] DB fetch error:', fetchErr);
    const err = new Error('Failed to load question.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to update question. Please try again.';
    throw err;
  }

  if (!existing) {
    const err = new Error('Question not found.');
    err.statusCode = 404;
    err.publicMessage = 'Question not found.';
    throw err;
  }

  await verifyClassOwnership(existing.class_id, teacherId);

  // Check usage state: hasSubmissions and isLive (in an active published or closed quiz)
  const [subsRes, linksRes] = await Promise.all([
    supabaseAdmin
      .from('submissions')
      .select('id')
      .eq('question_id', questionId)
      .limit(1),
    supabaseAdmin
      .from('quiz_questions')
      .select('quiz_id')
      .eq('question_id', questionId),
  ]);

  if (subsRes.error || linksRes.error) {
    console.error('[questionService.updateQuestion] usage check error:', subsRes.error || linksRes.error);
    const err = new Error('Failed to verify question usage.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to update question. Please try again.';
    throw err;
  }

  const hasSubmissions = (subsRes.data || []).length > 0;
  let isLive = false;
  const linkedQuizIds = [...new Set((linksRes.data || []).map((l) => l.quiz_id).filter(Boolean))];
  if (linkedQuizIds.length > 0) {
    const { data: liveQuizzes, error: liveErr } = await activeQuizzesQuery('id')
      .in('id', linkedQuizIds)
      .in('status', ['published', 'closed'])
      .limit(1);

    if (liveErr) {
      console.error('[questionService.updateQuestion] live quiz check error:', liveErr);
      const err = new Error('Failed to verify question usage.');
      err.statusCode = 500;
      err.publicMessage = 'Failed to update question. Please try again.';
      throw err;
    }
    isLive = (liveQuizzes || []).length > 0;
  }

  if (hasSubmissions || isLive) {
    const touchesLocked = QUESTION_LOCKED_WHEN_USED_FIELDS.some((field) =>
      Object.prototype.hasOwnProperty.call(patch, field)
    );
    if (touchesLocked) {
      const err = new Error('Question is locked for structural edits.');
      err.statusCode = 409;
      err.publicMessage =
        'This question has been used. Duplicate it to change the answer, options, type or concept.';
      throw err;
    }
  }

  const mergedCandidate = {
    class_id: existing.class_id,
    topic: Object.prototype.hasOwnProperty.call(patch, 'topic') ? patch.topic : existing.topic,
    type: Object.prototype.hasOwnProperty.call(patch, 'type') ? patch.type : existing.type,
    difficulty: Object.prototype.hasOwnProperty.call(patch, 'difficulty')
      ? patch.difficulty
      : existing.difficulty,
    content: Object.prototype.hasOwnProperty.call(patch, 'content') ? patch.content : existing.content,
    correct_answer: Object.prototype.hasOwnProperty.call(patch, 'correct_answer')
      ? patch.correct_answer
      : existing.correct_answer,
    options: Object.prototype.hasOwnProperty.call(patch, 'options') ? patch.options : existing.options,
    explanation: Object.prototype.hasOwnProperty.call(patch, 'explanation')
      ? patch.explanation
      : existing.explanation,
    concept_id: Object.prototype.hasOwnProperty.call(patch, 'concept_id')
      ? patch.concept_id
      : existing.concept_id,
  };

  const validation = validateCreateQuestionInput(mergedCandidate);
  if (!validation.isValid) {
    const err = new Error(validation.error);
    err.statusCode = 400;
    err.publicMessage = validation.error;
    throw err;
  }

  const valid = validation.data;
  const resolvedConceptName = await validateAndResolveConceptForClass(
    existing.class_id,
    valid.concept_id
  );

  const { data: updated, error: updateErr } = await supabaseAdmin
    .from('questions')
    .update({
      topic: valid.topic,
      type: valid.type,
      difficulty: valid.difficulty,
      content: valid.content,
      correct_answer: valid.correct_answer,
      options: valid.type === 'mcq' ? valid.options : null,
      explanation: valid.explanation,
      concept_id: valid.concept_id,
    })
    .eq('id', questionId)
    .is('deleted_at', null)
    .select('id, class_id, teacher_id, topic, type, difficulty, content, correct_answer, options, explanation, concept_id, created_at')
    .single();

  if (updateErr) {
    console.error('[questionService.updateQuestion] DB update error:', updateErr);
    const err = new Error('Failed to update question.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to update question. Please try again.';
    throw err;
  }

  return {
    ...updated,
    concept_name: resolvedConceptName,
  };
};

/**
 * Soft-deletes an active question.
 * - If it sits in any active draft quiz, removes its `quiz_questions` row and renumbers
 *   remaining positions sequentially (1..N).
 * - If it sits in any active published or closed quiz, soft-delete still succeeds and
 *   returns a `warning` string for the client.
 */
export const softDeleteQuestion = async (questionId, teacherId) => {
  const { data: existing, error: fetchErr } = await getActiveQuestionById(
    questionId,
    'id, class_id'
  );

  if (fetchErr) {
    console.error('[questionService.softDeleteQuestion] DB fetch error:', fetchErr);
    const err = new Error('Failed to delete question.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to delete question. Please try again.';
    throw err;
  }

  if (!existing) {
    const err = new Error('Question not found.');
    err.statusCode = 404;
    err.publicMessage = 'Question not found.';
    throw err;
  }

  await verifyClassOwnership(existing.class_id, teacherId);

  const { data: links, error: linksErr } = await supabaseAdmin
    .from('quiz_questions')
    .select('quiz_id, position')
    .eq('question_id', questionId);

  if (linksErr) {
    console.error('[questionService.softDeleteQuestion] quiz_questions lookup error:', linksErr);
    const err = new Error('Failed to delete question.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to delete question. Please try again.';
    throw err;
  }

  let warning = null;
  const linkedQuizIds = [...new Set((links || []).map((l) => l.quiz_id).filter(Boolean))];
  if (linkedQuizIds.length > 0) {
    const { data: quizzes, error: quizzesErr } = await activeQuizzesQuery('id, status').in(
      'id',
      linkedQuizIds
    );
    if (quizzesErr) {
      console.error('[questionService.softDeleteQuestion] quizzes lookup error:', quizzesErr);
      const err = new Error('Failed to delete question.');
      err.statusCode = 500;
      err.publicMessage = 'Failed to delete question. Please try again.';
      throw err;
    }

    const draftQuizIds = [];
    let liveCount = 0;
    for (const qz of quizzes || []) {
      if (qz.status === 'draft') draftQuizIds.push(qz.id);
      else if (qz.status === 'published' || qz.status === 'closed') liveCount += 1;
    }

    for (const draftQuizId of draftQuizIds) {
      const { error: delLinkErr } = await supabaseAdmin
        .from('quiz_questions')
        .delete()
        .eq('quiz_id', draftQuizId)
        .eq('question_id', questionId);
      if (delLinkErr) {
        console.error('[questionService.softDeleteQuestion] draft unlink error:', delLinkErr);
        const err = new Error('Failed to delete question.');
        err.statusCode = 500;
        err.publicMessage = 'Failed to delete question. Please try again.';
        throw err;
      }

      // Keep remaining draft quiz positions cleanly ordered 1..N
      const { data: remaining, error: remErr } = await supabaseAdmin
        .from('quiz_questions')
        .select('question_id, position')
        .eq('quiz_id', draftQuizId)
        .order('position', { ascending: true });

      if (remErr) {
        console.error('[questionService.softDeleteQuestion] reorder lookup error:', remErr);
        const err = new Error('Failed to delete question.');
        err.statusCode = 500;
        err.publicMessage = 'Failed to delete question. Please try again.';
        throw err;
      }

      for (let idx = 0; idx < (remaining || []).length; idx += 1) {
        const expectedPos = idx + 1;
        if (remaining[idx].position !== expectedPos) {
          await supabaseAdmin
            .from('quiz_questions')
            .update({ position: expectedPos })
            .eq('quiz_id', draftQuizId)
            .eq('question_id', remaining[idx].question_id);
        }
      }
    }

    if (liveCount > 0) {
      warning =
        'This question belonged to a published or closed quiz. It is now hidden from students and analytics, and quiz question totals have been updated.';
    }
  }

  const { error: deleteErr } = await supabaseAdmin
    .from('questions')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', questionId)
    .is('deleted_at', null);

  if (deleteErr) {
    console.error('[questionService.softDeleteQuestion] DB update error:', deleteErr);
    const err = new Error('Failed to delete question.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to delete question. Please try again.';
    throw err;
  }

  return { deleted: true, id: questionId, warning };
};

/**
 * Duplicates an active question in the same class (same fields and concept_id,
 * no quiz membership, no submissions). Returns the new copy.
 */
export const duplicateQuestion = async (questionId, teacherId) => {
  const { data: existing, error: fetchErr } = await getActiveQuestionById(
    questionId,
    'id, class_id, teacher_id, topic, type, difficulty, content, correct_answer, options, explanation, concept_id'
  );

  if (fetchErr) {
    console.error('[questionService.duplicateQuestion] DB fetch error:', fetchErr);
    const err = new Error('Failed to duplicate question.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to duplicate question. Please try again.';
    throw err;
  }

  if (!existing) {
    const err = new Error('Question not found.');
    err.statusCode = 404;
    err.publicMessage = 'Question not found.';
    throw err;
  }

  await verifyClassOwnership(existing.class_id, teacherId);

  let conceptName = null;
  if (existing.concept_id) {
    const { data: cRow } = await supabaseAdmin
      .from('concepts')
      .select('name')
      .eq('id', existing.concept_id)
      .maybeSingle();
    conceptName = cRow?.name ?? null;
  }

  const { data: copy, error: insertErr } = await supabaseAdmin
    .from('questions')
    .insert([{
      class_id: existing.class_id,
      teacher_id: teacherId,
      topic: existing.topic,
      type: existing.type,
      difficulty: existing.difficulty,
      content: existing.content,
      correct_answer: existing.correct_answer,
      options: existing.type === 'mcq' ? existing.options : null,
      explanation: existing.explanation ?? null,
      concept_id: existing.concept_id ?? null,
    }])
    .select('id, class_id, teacher_id, topic, type, difficulty, content, correct_answer, options, explanation, concept_id, created_at')
    .single();

  if (insertErr) {
    console.error('[questionService.duplicateQuestion] DB insert error:', insertErr);
    const err = new Error('Failed to duplicate question.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to duplicate question. Please try again.';
    throw err;
  }

  return {
    ...copy,
    concept_name: conceptName,
  };
};

/**
 * Generates AI question drafts for an owned class and concept.
 * Validates ownership & concept-subject alignment, loads concept metadata
 * (including prerequisite names), and calls the guarded provider with
 * interactive priority. NEVER persists anything to the database.
 */
export const generateQuestionsForClass = async (teacherId, payload) => {
  const { class_id, concept_id, difficulty, count, types, notes, avoid } = payload;
  await verifyClassOwnership(class_id, teacherId);

  const { data: cls, error: classErr } = await getActiveClassById(
    class_id,
    'id, subject, class_level, school_id'
  );
  if (classErr || !cls) {
    console.error('[questionService.generateQuestionsForClass] class lookup error:', classErr);
    const err = new Error('Failed to load class.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to generate questions. Please try again.';
    throw err;
  }

  const resolvedSubject = await resolveConceptSubject(cls.subject);
  if (!resolvedSubject) {
    const err = new Error('Class subject has no concept list.');
    err.statusCode = 400;
    err.publicMessage = "This class's subject has no concept list.";
    throw err;
  }

  const { data: conceptRow, error: conceptErr } = await supabaseAdmin
    .from('concepts')
    .select('id, subject, name, description, grade_band, class_levels, school_id')
    .eq('id', concept_id)
    .maybeSingle();

  if (conceptErr) {
    console.error('[questionService.generateQuestionsForClass] concept lookup error:', conceptErr);
    const err = new Error('Failed to load concept.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to generate questions. Please try again.';
    throw err;
  }

  if (!conceptRow) {
    const err = new Error('Concept not found.');
    err.statusCode = 400;
    err.publicMessage = 'Selected concept was not found.';
    throw err;
  }

  if (conceptRow.subject !== resolvedSubject || (conceptRow.school_id && conceptRow.school_id !== cls.school_id)) {
    const err = new Error('Concept subject mismatch.');
    err.statusCode = 400;
    err.publicMessage = 'Selected concept does not belong to this class subject.';
    throw err;
  }

  if (cls.class_level && conceptRow.class_levels && !conceptRow.class_levels.includes(cls.class_level)) {
    const err = new Error('Concept level mismatch.');
    err.statusCode = 400;
    err.publicMessage = 'Selected concept does not apply to this class level.';
    throw err;
  }

  const { data: prereqEdges } = await supabaseAdmin
    .from('concept_prerequisites')
    .select('prerequisite_id')
    .eq('concept_id', conceptRow.id);

  let prerequisiteNames = [];
  const prereqIds = [...new Set((prereqEdges || []).map((e) => e.prerequisite_id).filter(Boolean))];
  if (prereqIds.length > 0) {
    const { data: prereqRows } = await supabaseAdmin
      .from('concepts')
      .select('id, name')
      .in('id', prereqIds);
    prerequisiteNames = (prereqRows || []).map((p) => p.name).filter(Boolean);
  }

  const provider = getProvider();
  return generateQuestionDrafts(provider, {
    classId: class_id,
    schoolId: cls.school_id ?? null,
    subject: resolvedSubject,
    concept: {
      id: conceptRow.id,
      name: conceptRow.name,
      description: conceptRow.description ?? '',
      grade_band: conceptRow.grade_band ?? cls.class_level ?? '',
      prerequisites: prerequisiteNames,
    },
    difficulty,
    count,
    types,
    notes,
    avoid,
  });
};

/**
 * Bulk-inserts reviewed AI-generated questions in one statement with
 * `ai_generated = true` and `generation_meta`, and optionally appends them
 * to a DRAFT quiz of the same class owned by the teacher.
 * If the quiz step fails, reports which questions were saved.
 */
export const batchCreateQuestions = async (teacherId, payload) => {
  const { class_id, questions, quiz_id } = payload;
  await verifyClassOwnership(class_id, teacherId);

  // Re-validate every distinct concept_id against the class's resolved subject
  const uniqueConceptIds = [...new Set(questions.map((q) => q.concept_id).filter(Boolean))];
  const conceptNameById = new Map();
  for (const cid of uniqueConceptIds) {
    const name = await validateAndResolveConceptForClass(class_id, cid);
    conceptNameById.set(cid, name);
  }

  // Validate target quiz upfront if provided (must be active draft in same class)
  let targetQuiz = null;
  if (quiz_id) {
    const { data: qz, error: qzErr } = await activeQuizzesQuery('id, class_id, status')
      .eq('id', quiz_id)
      .eq('class_id', class_id)
      .maybeSingle();

    if (qzErr) {
      console.error('[questionService.batchCreateQuestions] quiz lookup error:', qzErr);
      const err = new Error('Failed to load target quiz.');
      err.statusCode = 500;
      err.publicMessage = 'Failed to load target quiz. Please try again.';
      throw err;
    }
    if (!qz) {
      const err = new Error('Quiz not found in this class.');
      err.statusCode = 404;
      err.publicMessage = 'Target quiz not found in this class.';
      throw err;
    }
    if (qz.status !== 'draft') {
      const err = new Error('Can only add questions to a draft quiz.');
      err.statusCode = 409;
      err.publicMessage = 'Questions can only be added to a draft quiz.';
      throw err;
    }
    targetQuiz = qz;
  }

  const generatedAt = new Date().toISOString();
  const providerName = String(process.env.AI_PROVIDER || 'gemini').trim().toLowerCase();
  const modelName = providerName === 'claude'
    ? (process.env.ANTHROPIC_MODEL || '').trim() || 'claude-haiku-4-5'
    : (process.env.GEMINI_MODEL || '').trim() || 'gemini-3.8-flash';

  const insertRows = questions.map((q) => ({
    class_id,
    teacher_id: teacherId,
    topic: q.topic,
    type: q.type,
    difficulty: q.difficulty,
    content: q.content,
    correct_answer: q.correct_answer,
    options: q.type === 'mcq' ? q.options : null,
    explanation: q.explanation ?? null,
    concept_id: q.concept_id ?? null,
    ai_generated: true,
    generation_meta: {
      model: modelName,
      generated_at: generatedAt,
      check_status: q.check_status,
      rationale: q.rationale,
      tested_concept_id: q.concept_id ?? null,
      prompt_version: PROMPT_VERSION,
    },
  }));

  const { data: savedRows, error: insertErr } = await supabaseAdmin
    .from('questions')
    .insert(insertRows)
    .select('id, class_id, teacher_id, topic, type, difficulty, content, correct_answer, options, explanation, concept_id, ai_generated, generation_meta, created_at');

  if (insertErr) {
    console.error('[questionService.batchCreateQuestions] bulk insert error:', insertErr);
    const err = new Error('Failed to save questions.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to save questions. Please try again.';
    throw err;
  }

  const saved = (savedRows || []).map((q) => ({
    ...q,
    ai_generated: Boolean(q.ai_generated),
    check_status: q.generation_meta?.check_status ?? null,
    concept_name: q.concept_id ? (conceptNameById.get(q.concept_id) ?? null) : null,
  }));

  let quizAttached = false;
  let quizError = null;

  if (targetQuiz && saved.length > 0) {
    try {
      const { data: existingLinks, error: linksErr } = await supabaseAdmin
        .from('quiz_questions')
        .select('position')
        .eq('quiz_id', targetQuiz.id)
        .order('position', { ascending: false })
        .limit(1);

      if (linksErr) throw linksErr;
      const startPos = existingLinks && existingLinks.length > 0 ? Number(existingLinks[0].position) + 1 : 0;

      const linkRows = saved.map((q, idx) => ({
        quiz_id: targetQuiz.id,
        question_id: q.id,
        position: startPos + idx,
      }));

      const { error: attachErr } = await supabaseAdmin
        .from('quiz_questions')
        .insert(linkRows);

      if (attachErr) throw attachErr;
      quizAttached = true;
    } catch (err) {
      console.error('[questionService.batchCreateQuestions] quiz attach failed:', err?.message || err);
      quizError = 'Questions were saved to your class bank, but could not be added to the draft quiz.';
    }
  }

  return {
    questions: saved,
    saved_ids: saved.map((q) => q.id),
    quiz_id: targetQuiz ? targetQuiz.id : null,
    quiz_attached: quizAttached,
    quiz_error: quizError,
  };
};
