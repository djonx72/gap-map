import supabaseAdmin from '../lib/supabaseAdmin.js';
import { verifyStudentEnrollment } from './classService.js';
import { updateStudentProfile } from './studentProfileService.js';
import { analyseAnswer } from '../ai/analyseAnswer.js';
import { isUsableAnalysis } from './insightsCalculations.js';

export const QUIZ_AI_CONCURRENCY = 5;

/**
 * Runs an async mapper over `items` with at most `concurrency` in-flight tasks,
 * preserving the original input order in the returned array.
 *
 * @template T, R
 * @param {T[]} items
 * @param {number} concurrency
 * @param {(item: T, index: number) => Promise<R>} mapper
 * @returns {Promise<R[]>}
 */
export async function mapWithConcurrency(items, concurrency, mapper) {
  if (!Array.isArray(items) || items.length === 0) return [];

  const limit = Math.max(1, Math.min(concurrency, items.length));
  const output = new Array(items.length);
  let nextIndex = 0;

  async function worker() {
    while (true) {
      const current = nextIndex;
      nextIndex += 1;
      if (current >= items.length) break;
      output[current] = await mapper(items[current], current);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => worker()));
  return output;
}

export const processQuizSubmission = async (studentId, answers) => {
  if (!Array.isArray(answers) || answers.length === 0) {
    return [];
  }

  // Deduplicate intra-request question_ids (keep first occurrence)
  const seenQuestionIds = new Set();
  const uniqueAnswers = [];
  for (const answer of answers) {
    const qId = typeof answer?.question_id === 'string' ? answer.question_id.trim() : '';
    if (!qId || seenQuestionIds.has(qId)) continue;
    seenQuestionIds.add(qId);
    uniqueAnswers.push({
      question_id: qId,
      cleanAnswer: typeof answer.answer_content === 'string' ? answer.answer_content.trim() : '',
    });
  }

  if (uniqueAnswers.length === 0) {
    return [];
  }

  const questionIds = uniqueAnswers.map((a) => a.question_id);

  // 1. Batch-fetch all referenced questions
  const { data: questionsData, error: questionsError } = await supabaseAdmin
    .from('questions')
    .select('id, class_id, topic, type, difficulty, content, correct_answer, options, explanation')
    .in('id', questionIds);

  if (questionsError) {
    console.error('[processQuizSubmission] Failed to batch-fetch questions:', questionsError);
    const err = new Error('Failed to load quiz questions.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to process your quiz submission. Please try again.';
    throw err;
  }

  const questionById = new Map((questionsData || []).map((q) => [q.id, q]));
  const classIds = [...new Set((questionsData || []).map((q) => q.class_id).filter(Boolean))];

  if (classIds.length === 0) {
    return [];
  }

  // 2. Batch-verify enrollments & fetch class subjects in parallel
  const [enrollmentsRes, classesRes, existingSubsRes] = await Promise.all([
    supabaseAdmin
      .from('class_enrollments')
      .select('class_id')
      .eq('student_id', studentId)
      .in('class_id', classIds),
    supabaseAdmin
      .from('classes')
      .select('id, subject')
      .in('id', classIds),
    supabaseAdmin
      .from('submissions')
      .select('id, question_id, answer_content')
      .eq('student_id', studentId)
      .in('question_id', questionIds),
  ]);

  if (enrollmentsRes.error) {
    console.error('[processQuizSubmission] Failed to batch-verify enrollments:', enrollmentsRes.error);
    const err = new Error('Failed to verify class enrollment.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to process your quiz submission. Please try again.';
    throw err;
  }

  if (existingSubsRes.error) {
    console.error('[processQuizSubmission] Failed to check existing submissions:', existingSubsRes.error);
    const err = new Error('Failed to check existing submissions.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to process your quiz submission. Please try again.';
    throw err;
  }

  const enrolledClassIds = new Set((enrollmentsRes.data || []).map((e) => e.class_id));
  const subjectByClassId = new Map(
    (classesRes.data || []).map((c) => [c.id, c.subject || 'General'])
  );
  const existingSubByQuestionId = new Map(
    (existingSubsRes.data || []).map((s) => [s.question_id, s])
  );

  // 3. Batch-check which existing submissions already have a usable AI analysis
  const existingSubIds = (existingSubsRes.data || []).map((s) => s.id);
  const analyzedSubIds = new Set();
  if (existingSubIds.length > 0) {
    const { data: existingAnalyses, error: analysesError } = await supabaseAdmin
      .from('ai_analyses')
      .select('submission_id, root_gap, confidence_score')
      .in('submission_id', existingSubIds);

    if (analysesError) {
      console.error('[processQuizSubmission] Failed to check existing analyses:', analysesError);
      const err = new Error('Failed to check existing analyses.');
      err.statusCode = 500;
      err.publicMessage = 'Failed to process your quiz submission. Please try again.';
      throw err;
    }

    for (const row of existingAnalyses || []) {
      if (isUsableAnalysis(row)) {
        analyzedSubIds.add(row.submission_id);
      }
    }
  }

  // 4. Filter to eligible work items (preserving original submission order)
  const workItems = [];
  for (const item of uniqueAnswers) {
    const question = questionById.get(item.question_id);
    if (!question) {
      console.warn(`[processQuizSubmission] Question not found: ${item.question_id}`);
      continue;
    }

    if (!enrolledClassIds.has(question.class_id)) {
      console.warn(
        `[processQuizSubmission] Enrollment check failed for studentId: ${studentId}, question_id: ${item.question_id}, classId: ${question.class_id}`
      );
      continue;
    }

    const existingSub = existingSubByQuestionId.get(item.question_id);
    if (existingSub && analyzedSubIds.has(existingSub.id)) {
      console.warn(
        `[processQuizSubmission] Genuine duplicate skipped — already analyzed. studentId: ${studentId}, question_id: ${item.question_id}`
      );
      continue;
    }

    workItems.push({
      question,
      subject: subjectByClassId.get(question.class_id) || 'General',
      existingSub: existingSub || null,
      cleanAnswer: item.cleanAnswer,
    });
  }

  // 5. Run submission insert + Gemini AI analysis + ai_analyses insert with bounded concurrency
  const processed = await mapWithConcurrency(
    workItems,
    QUIZ_AI_CONCURRENCY,
    async ({ question, subject, existingSub, cleanAnswer }) => {
      try {
        let submission_id;
        let finalAnswerContent = cleanAnswer;

        if (existingSub) {
          console.warn(
            `[processQuizSubmission] Retrying incomplete submission — no prior analysis found. studentId: ${studentId}, question_id: ${question.id}`
          );
          submission_id = existingSub.id;
          finalAnswerContent = existingSub.answer_content;
        } else {
          const { data: newSubmission, error: insertError } = await supabaseAdmin
            .from('submissions')
            .insert([{
              question_id: question.id,
              student_id: studentId,
              answer_content: cleanAnswer,
            }])
            .select('id')
            .single();

          if (insertError) {
            console.error(
              `[processQuizSubmission] Failed to insert submission for question_id: ${question.id}`,
              insertError
            );
            return null;
          }

          submission_id = newSubmission.id;
        }

        let aiResult;
        try {
          aiResult = await analyseAnswer({
            submission_id,
            subject,
            topic: question.topic,
            difficulty: question.difficulty,
            question: question.content,
            correct_answer: question.correct_answer,
            student_answer: finalAnswerContent,
            question_type: question.type,
            options: question.options || [],
            question_explanation: question.explanation || null,
          });
        } catch (err) {
          console.error(`[processQuizSubmission] AI call failed for question_id: ${question.id}`, err);
          return null;
        }

        if (!isUsableAnalysis(aiResult)) {
          console.warn(
            `[processQuizSubmission] AI engine returned unusable fallback for question_id: ${question.id} — skipping ai_analyses insert so submission remains retryable.`
          );
          return null;
        }

        const { error: aiInsertError } = await supabaseAdmin
          .from('ai_analyses')
          .insert([{
            submission_id,
            is_correct: aiResult.is_correct,
            root_gap: aiResult.root_gap,
            explanation: aiResult.explanation,
            next_step: aiResult.next_step ?? null,
            teacher_report: aiResult.teacher_report,
            confidence_score: aiResult.confidence_score,
          }]);

        if (aiInsertError) {
          console.error(
            `[processQuizSubmission] Failed to insert ai_analysis for submission_id: ${submission_id}`,
            aiInsertError
          );
          return null;
        }

        return {
          subject,
          // Strictly exclude teacher_report from student-facing result
          result: {
            question_id: question.id,
            question_text: question.content,
            question_type: question.type,
            topic: question.topic,
            student_answer: finalAnswerContent,
            is_correct: aiResult.is_correct,
            root_gap: aiResult.root_gap,
            explanation: aiResult.explanation,
            next_step: aiResult.next_step ?? null,
            confidence_score: aiResult.confidence_score,
          },
        };
      } catch (err) {
        console.error(
          `[processQuizSubmission] Unexpected error processing answer for question_id: ${question.id}`,
          err
        );
        return null;
      }
    }
  );

  // 6. Update student_profiles sequentially to prevent read-modify-write races on shared topics
  const results = [];
  for (const item of processed) {
    if (!item) continue;

    try {
      await updateStudentProfile(studentId, item.subject, item.result.topic, item.result.is_correct);
    } catch (err) {
      console.error(
        `[processQuizSubmission] Failed to update student profile for studentId: ${studentId}, topic: ${item.result.topic}`,
        err
      );
    }

    results.push(item.result);
  }

  return results;
};

export const getSubmissionStatus = async (classId, studentId) => {
  await verifyStudentEnrollment(classId, studentId);

  const { data: questions, error: questionsError } = await supabaseAdmin
    .from('questions')
    .select('id')
    .eq('class_id', classId);

  if (questionsError) {
    console.error('[submissionService.getSubmissionStatus] questions DB error:', questionsError);
    const err = new Error('Failed to check quiz status.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to check quiz status. Please try again.';
    throw err;
  }

  const total = questions.length;
  if (total === 0) {
    return { completed: false, answered: 0, total: 0 };
  }

  const questionIds = questions.map(q => q.id);

  const { data: submissions, error: submissionsError } = await supabaseAdmin
    .from('submissions')
    .select('id')
    .eq('student_id', studentId)
    .in('question_id', questionIds);

  if (submissionsError) {
    console.error('[submissionService.getSubmissionStatus] submissions DB error:', submissionsError);
    const err = new Error('Failed to check quiz status.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to check quiz status. Please try again.';
    throw err;
  }

  if (submissions.length === 0) {
    return { completed: false, answered: 0, total };
  }

  const submissionIds = submissions.map(s => s.id);

  const { data: aiAnalyses, error: analysesError } = await supabaseAdmin
    .from('ai_analyses')
    .select('submission_id, root_gap, confidence_score')
    .in('submission_id', submissionIds);

  if (analysesError) {
    console.error('[submissionService.getSubmissionStatus] ai_analyses DB error:', analysesError);
    const err = new Error('Failed to check quiz status.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to check quiz status. Please try again.';
    throw err;
  }

  const analyzedIds = new Set(
    (aiAnalyses || []).filter((a) => isUsableAnalysis(a)).map((a) => a.submission_id)
  );
  const answered = submissions.filter(s => analyzedIds.has(s.id)).length;

  return { completed: answered >= total, answered, total };
};

export const getStudentClassResults = async (classId, studentId) => {
  await verifyStudentEnrollment(classId, studentId);

  // 1. Fetch class questions in quiz order (never select correct_answer)
  const { data: questions, error: questionsError } = await supabaseAdmin
    .from('questions')
    .select('id, topic, type, content')
    .eq('class_id', classId)
    .order('created_at', { ascending: true });

  if (questionsError) {
    console.error('[submissionService.getStudentClassResults] questions DB error:', questionsError);
    const err = new Error('Failed to load quiz results.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to load your quiz results. Please try again.';
    throw err;
  }

  if (!questions || questions.length === 0) {
    return [];
  }

  const questionIds = questions.map(q => q.id);

  // 2. Fetch this student's submissions for those questions
  const { data: submissions, error: submissionsError } = await supabaseAdmin
    .from('submissions')
    .select('id, question_id, answer_content')
    .eq('student_id', studentId)
    .in('question_id', questionIds);

  if (submissionsError) {
    console.error('[submissionService.getStudentClassResults] submissions DB error:', submissionsError);
    const err = new Error('Failed to load quiz results.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to load your quiz results. Please try again.';
    throw err;
  }

  if (!submissions || submissions.length === 0) {
    return [];
  }

  const submissionIds = submissions.map(s => s.id);

  // 3. Fetch student-safe AI analyses (strictly excluding teacher_report)
  const { data: aiAnalyses, error: analysesError } = await supabaseAdmin
    .from('ai_analyses')
    .select('submission_id, is_correct, root_gap, explanation, next_step, confidence_score')
    .in('submission_id', submissionIds);

  if (analysesError) {
    console.error('[submissionService.getStudentClassResults] ai_analyses DB error:', analysesError);
    const err = new Error('Failed to load quiz results.');
    err.statusCode = 500;
    err.publicMessage = 'Failed to load your quiz results. Please try again.';
    throw err;
  }

  const submissionByQuestionId = new Map(submissions.map(s => [s.question_id, s]));
  const analysisBySubmissionId = new Map((aiAnalyses || []).map(a => [a.submission_id, a]));

  const results = [];
  for (const question of questions) {
    const submission = submissionByQuestionId.get(question.id);
    if (!submission) continue;

    const analysis = analysisBySubmissionId.get(submission.id);
    if (!analysis || !isUsableAnalysis(analysis)) continue;

    results.push({
      question_id: question.id,
      question_text: question.content,
      question_type: question.type,
      topic: question.topic,
      student_answer: submission.answer_content,
      is_correct: analysis.is_correct,
      root_gap: analysis.root_gap,
      explanation: analysis.explanation,
      next_step: analysis.next_step ?? null,
      confidence_score: analysis.confidence_score !== null && analysis.confidence_score !== undefined
        ? Number(analysis.confidence_score)
        : null,
    });
  }

  return results;
};
