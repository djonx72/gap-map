import supabaseAdmin from '../lib/supabaseAdmin.js';
import { activeQuestionsQuery, getActiveClassById } from './activeRecords.js';
import { createSchoolConcept, resolveConceptSubject } from './conceptService.js';
import { fetchAllPaginated, IN_BATCH_SIZE } from './insightsService.js';

const cleanLabel = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 120) : '');
export const normalizeConceptSuggestion = (value) => cleanLabel(value).toLowerCase();

function fail(context, error, publicMessage = 'Could not review concept suggestions. Please try again.') {
  console.error(`[conceptSuggestionService.${context}] DB error:`, error?.message || error);
  const err = new Error(`DB query failed in ${context}`);
  err.statusCode = 500;
  err.publicMessage = publicMessage;
  return err;
}

async function getTeacherClass(classId, teacherId, schoolId) {
  const { data, error } = await getActiveClassById(
    classId,
    'id, subject, class_level, school_id, teacher_id'
  );
  if (error) throw fail('getTeacherClass', error);
  if (!data || data.teacher_id !== teacherId) {
    const err = new Error('Class not found.');
    err.statusCode = 404;
    err.publicMessage = 'Class not found.';
    throw err;
  }
  if (!schoolId || data.school_id !== schoolId) {
    const err = new Error('Class school mismatch.');
    err.statusCode = 403;
    err.publicMessage = 'You do not have access to this class.';
    throw err;
  }
  const subject = await resolveConceptSubject(data.subject);
  return { ...data, subject };
}

async function getSuggestionSnapshot(classId, classData) {
  const questions = await fetchAllPaginated(
    (_batch, from, to) => activeQuestionsQuery('id, topic, content, concept_id')
      .eq('class_id', classId)
      .range(from, to),
    { context: 'conceptSuggestions.questions' }
  );
  const questionById = new Map(questions.map((q) => [q.id, q]));
  const questionIds = questions.map((q) => q.id);
  const submissions = questionIds.length
    ? await fetchAllPaginated(
      (batch, from, to) => supabaseAdmin.from('submissions')
        .select('id, question_id')
        .in('question_id', batch)
        .range(from, to),
      {
        batches: Array.from({ length: Math.ceil(questionIds.length / IN_BATCH_SIZE) }, (_, index) =>
          questionIds.slice(index * IN_BATCH_SIZE, (index + 1) * IN_BATCH_SIZE)),
        context: 'conceptSuggestions.submissions',
      }
    )
    : [];
  const submissionIds = submissions.map((s) => s.id);
  const analyses = submissionIds.length
    ? await fetchAllPaginated(
      (batch, from, to) => supabaseAdmin.from('ai_analyses')
        .select('id, submission_id, suggested_concept')
        .eq('concept_flagged', true)
        .in('submission_id', batch)
        .range(from, to),
      {
        batches: Array.from({ length: Math.ceil(submissionIds.length / IN_BATCH_SIZE) }, (_, index) =>
          submissionIds.slice(index * IN_BATCH_SIZE, (index + 1) * IN_BATCH_SIZE)),
        context: 'conceptSuggestions.analyses',
      }
    )
    : [];

  const submissionById = new Map(submissions.map((s) => [s.id, s]));
  const groups = new Map();
  for (const analysis of analyses) {
    const suggestion = cleanLabel(analysis.suggested_concept);
    const key = normalizeConceptSuggestion(suggestion);
    const submission = submissionById.get(analysis.submission_id);
    const question = submission ? questionById.get(submission.question_id) : null;
    if (!key || !question) continue;
    if (!groups.has(key)) groups.set(key, { key, label: suggestion, analysisIds: [], questions: new Map() });
    const group = groups.get(key);
    group.analysisIds.push(analysis.id);
    group.questions.set(question.id, {
      question_id: question.id,
      topic: question.topic,
      content: question.content,
      concept_id: question.concept_id,
    });
  }

  const { data: reviews, error: reviewsError } = await supabaseAdmin
    .from('concept_suggestion_reviews')
    .select('suggestion_key, status, concept_id')
    .eq('class_id', classId);
  if (reviewsError) throw fail('getSuggestionReviews', reviewsError);
  const reviewByKey = new Map((reviews || []).map((review) => [review.suggestion_key, review]));

  const [sharedTargetsRes, schoolTargetsRes] = await Promise.all([
    supabaseAdmin.from('concepts')
      .select('id, name, subject, class_levels, school_id')
      .eq('subject', classData.subject)
      .is('school_id', null),
    supabaseAdmin.from('concepts')
      .select('id, name, subject, class_levels, school_id')
      .eq('subject', classData.subject)
      .eq('school_id', classData.school_id),
  ]);
  if (sharedTargetsRes.error) throw fail('getSharedConcepts', sharedTargetsRes.error);
  if (schoolTargetsRes.error) throw fail('getSchoolConcepts', schoolTargetsRes.error);
  const mergeTargets = [...(sharedTargetsRes.data || []), ...(schoolTargetsRes.data || [])]
    .filter((concept) => !classData.class_level || !concept.class_levels || concept.class_levels.includes(classData.class_level))
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return [...groups.values()]
    .filter((group) => !reviewByKey.has(group.key))
    .sort((a, b) => a.label.localeCompare(b.label))
    .map((group) => ({
      key: group.key,
      suggested_concept: group.label,
      count: group.analysisIds.length,
      examples: [...group.questions.values()].slice(0, 3).map(({ concept_id: _conceptId, ...example }) => example),
      merge_targets: mergeTargets,
      analysisIds: group.analysisIds,
      questionIds: [...group.questions.keys()],
    }));
}

export async function listConceptSuggestions({ classId, teacherId, schoolId }) {
  const classData = await getTeacherClass(classId, teacherId, schoolId);
  const suggestions = await getSuggestionSnapshot(classId, classData);
  return suggestions.map(({ analysisIds: _analysisIds, questionIds: _questionIds, ...suggestion }) => suggestion);
}

export async function reviewConceptSuggestion({
  classId,
  teacherId,
  schoolId,
  suggestion,
  action,
  name,
  conceptId,
  tagQuestions = false,
}) {
  const classData = await getTeacherClass(classId, teacherId, schoolId);
  const key = normalizeConceptSuggestion(suggestion);
  if (!key) {
    const err = new Error('A suggested concept is required.');
    err.statusCode = 400;
    err.publicMessage = err.message;
    throw err;
  }
  if (!['approve', 'merge', 'dismiss'].includes(action)) {
    const err = new Error('Action must be approve, merge, or dismiss.');
    err.statusCode = 400;
    err.publicMessage = err.message;
    throw err;
  }

  const { data: priorReview, error: priorError } = await supabaseAdmin
    .from('concept_suggestion_reviews')
    .select('status, concept_id')
    .eq('class_id', classId)
    .eq('suggestion_key', key)
    .maybeSingle();
  if (priorError) throw fail('getPriorReview', priorError);
  if (priorReview?.status === 'dismissed') {
    const err = new Error('This suggestion was dismissed and cannot be reopened.');
    err.statusCode = 409;
    err.publicMessage = err.message;
    throw err;
  }
  if (priorReview) {
    const err = new Error('This suggestion has already been reviewed.');
    err.statusCode = 409;
    err.publicMessage = err.message;
    throw err;
  }

  const suggestions = await getSuggestionSnapshot(classId, classData);
  const group = suggestions.find((item) => item.key === key);
  if (!group) {
    const err = new Error('Suggestion not found in this class.');
    err.statusCode = 404;
    err.publicMessage = err.message;
    throw err;
  }

  let targetConcept = null;
  if (action === 'approve') {
    targetConcept = await createSchoolConcept({
      subject: classData.subject,
      classLevel: classData.class_level,
      schoolId: classData.school_id,
      name: cleanLabel(name) || group.suggested_concept,
    });
  } else if (action === 'merge') {
    if (typeof conceptId !== 'string') {
      const err = new Error('concept_id is required when merging a suggestion.');
      err.statusCode = 400;
      err.publicMessage = err.message;
      throw err;
    }
    const { data, error } = await supabaseAdmin.from('concepts')
      .select('id, subject, school_id, class_levels, name')
      .eq('id', conceptId)
      .maybeSingle();
    if (error) throw fail('getMergeConcept', error);
    if (!data || data.subject !== classData.subject || (data.school_id && data.school_id !== classData.school_id) ||
      (classData.class_level && data.class_levels && !data.class_levels.includes(classData.class_level))) {
      const err = new Error('The selected concept is outside this class subject, school, or level.');
      err.statusCode = 400;
      err.publicMessage = err.message;
      throw err;
    }
    targetConcept = data;
  }

  if (action !== 'dismiss') {
    const { error: analysesError } = await supabaseAdmin.from('ai_analyses')
      .update({ concept_id: targetConcept.id, concept_flagged: false, suggested_concept: null })
      .in('id', group.analysisIds);
    if (analysesError) throw fail('assignAnalyses', analysesError);
    if (tagQuestions && group.questionIds.length) {
      const { error: questionsError } = await supabaseAdmin.from('questions')
        .update({ concept_id: targetConcept.id })
        .in('id', group.questionIds)
        .eq('class_id', classId);
      if (questionsError) throw fail('tagQuestions', questionsError);
    }
  }

  const review = {
    class_id: classId,
    school_id: classData.school_id,
    subject: classData.subject,
    class_level: classData.class_level,
    suggestion_key: key,
    suggestion_label: group.suggested_concept,
    status: action === 'approve' ? 'approved' : action === 'merge' ? 'merged' : 'dismissed',
    concept_id: targetConcept?.id ?? null,
    reviewed_by: teacherId,
    updated_at: new Date().toISOString(),
  };
  const { error: reviewError } = await supabaseAdmin.from('concept_suggestion_reviews')
    .upsert(review, { onConflict: 'class_id,suggestion_key' });
  if (reviewError) throw fail('saveReview', reviewError);
  return { status: review.status, concept: targetConcept ? { id: targetConcept.id, name: targetConcept.name } : null };
}
