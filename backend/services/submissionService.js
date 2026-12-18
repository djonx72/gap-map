import supabaseAdmin from '../lib/supabaseAdmin.js';
import { verifyStudentEnrollment } from './classService.js';
import { updateStudentProfile } from './studentProfileService.js';
import { tryGradeLocally } from '../ai/analyseAnswer.js';
import { getAiHealth } from '../ai/providers/index.js';
import { isUsableAnalysis } from './insightsCalculations.js';
import {
  activeQuestionsQuery,
  filterActiveQuestionIds,
  getActiveQuizById,
  getActiveQuizWithClass,
} from './activeRecords.js';

const makeError = (statusCode, publicMessage, internalMessage) => {
  const err = new Error(internalMessage || publicMessage);
  err.statusCode = statusCode;
  err.publicMessage = publicMessage;
  return err;
};

export const processQuizSubmission = async (studentId, quizId, answers) => {
  const noopAfterResponse = async () => {};

  if (!Array.isArray(answers) || answers.length === 0) {
    return { quiz_id: quizId, total: 0, pending: 0, afterResponse: noopAfterResponse };
  }

  // 1. Verify quiz and its parent class are active, and quiz is published (draft/deleted/unknown -> 404, closed -> 403)
  const { quiz, cls, error: quizError } = await getActiveQuizWithClass(quizId, {
    quizSelect: 'id, class_id, status',
    classSelect: 'id, subject',
  });

  if (quizError) {
    console.error('[processQuizSubmission] Failed to fetch quiz:', quizError);
    throw makeError(500, 'Failed to process your quiz submission. Please try again.', 'Failed to load quiz.');
  }

  if (!quiz || !cls || quiz.status === 'draft') {
    throw makeError(404, 'Quiz not found.');
  }

  // 2. Verify enrollment ONCE for the quiz's class
  await verifyStudentEnrollment(quiz.class_id, studentId);

  if (quiz.status === 'closed') {
    throw makeError(403, 'This quiz is closed.');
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
    return { quiz_id: quizId, total: answers.length, pending: 0, afterResponse: noopAfterResponse };
  }

  // 3. Load the quiz's question ID set and reject the whole request with 400
  //    if ANY submitted question_id is not part of this quiz.
  const { data: quizQuestionRows, error: qqError } = await supabaseAdmin
    .from('quiz_questions')
    .select('question_id')
    .eq('quiz_id', quizId);

  if (qqError) {
    console.error('[processQuizSubmission] Failed to load quiz questions:', qqError);
    throw makeError(500, 'Failed to process your quiz submission. Please try again.', 'Failed to load quiz questions.');
  }

  const quizQuestionIds = new Set((quizQuestionRows || []).map((r) => r.question_id));
  for (const item of uniqueAnswers) {
    if (!quizQuestionIds.has(item.question_id)) {
      throw makeError(400, 'One or more answers do not belong to this quiz.');
    }
  }

  const questionIds = uniqueAnswers.map((a) => a.question_id);

  // 4. Batch-fetch active referenced questions and existing submissions for (student, quiz)
  const [questionsRes, existingSubsRes] = await Promise.all([
    activeQuestionsQuery(
      'id, class_id, topic, type, difficulty, content, correct_answer, options, explanation, concept_id'
    ).in('id', questionIds),
    supabaseAdmin
      .from('submissions')
      .select('id, question_id, answer_content')
      .eq('student_id', studentId)
      .eq('quiz_id', quizId)
      .in('question_id', questionIds),
  ]);

  if (questionsRes.error) {
    console.error('[processQuizSubmission] Failed to batch-fetch questions:', questionsRes.error);
    throw makeError(500, 'Failed to process your quiz submission. Please try again.', 'Failed to load quiz questions.');
  }

  if (existingSubsRes.error) {
    console.error('[processQuizSubmission] Failed to check existing submissions:', existingSubsRes.error);
    throw makeError(500, 'Failed to process your quiz submission. Please try again.', 'Failed to check existing submissions.');
  }

  const questionById = new Map((questionsRes.data || []).map((q) => [q.id, q]));
  // Reject with clear 404 (no partial processing) if any submitted quiz question was hidden mid-quiz
  for (const item of uniqueAnswers) {
    if (!questionById.has(item.question_id)) {
      throw makeError(404, 'One or more questions in this quiz are no longer available.');
    }
  }
  const subject = cls.subject || 'General';
  const existingSubByQuestionId = new Map(
    (existingSubsRes.data || []).map((s) => [s.question_id, s])
  );

  // 5. Batch-check existing analyses and jobs for any already-submitted questions
  const existingSubIds = (existingSubsRes.data || []).map((s) => s.id);
  const existingAnalysisSubIds = new Set();
  const existingJobBySubId = new Map();

  if (existingSubIds.length > 0) {
    const [existingAnalysesRes, existingJobsRes] = await Promise.all([
      supabaseAdmin
        .from('ai_analyses')
        .select('submission_id, root_gap, confidence_score')
        .in('submission_id', existingSubIds),
      supabaseAdmin
        .from('analysis_jobs')
        .select('id, submission_id, status')
        .in('submission_id', existingSubIds),
    ]);

    if (existingAnalysesRes.error) {
      console.error('[processQuizSubmission] Failed to check existing analyses:', existingAnalysesRes.error);
      throw makeError(500, 'Failed to process your quiz submission. Please try again.', 'Failed to check existing analyses.');
    }

    if (existingJobsRes.error) {
      console.error('[processQuizSubmission] Failed to check existing analysis jobs:', existingJobsRes.error);
      throw makeError(500, 'Failed to process your quiz submission. Please try again.', 'Failed to check existing analysis jobs.');
    }

    for (const row of existingAnalysesRes.data || []) {
      existingAnalysisSubIds.add(row.submission_id);
    }
    for (const job of existingJobsRes.data || []) {
      existingJobBySubId.set(job.submission_id, job);
    }
  }

  // 6. Pre-filter already submitted answers and collect new rows + legacy recovery jobs
  const newSubmissionRows = [];
  const jobsToInsert = [];
  let pendingCount = 0;

  for (const item of uniqueAnswers) {
    if (!questionById.has(item.question_id)) {
      continue;
    }

    const existingSub = existingSubByQuestionId.get(item.question_id);
    if (existingSub) {
      if (existingAnalysisSubIds.has(existingSub.id)) {
        // Already analysed — skip
        continue;
      }

      const existingJob = existingJobBySubId.get(existingSub.id);
      if (!existingJob) {
        // Recovery for legacy stuck submission with no job and no analysis
        jobsToInsert.push({ submission_id: existingSub.id, status: 'pending' });
        pendingCount += 1;
      } else if (existingJob.status === 'pending' || existingJob.status === 'processing') {
        pendingCount += 1;
      }
      continue;
    }

    newSubmissionRows.push({
      quiz_id: quizId,
      question_id: item.question_id,
      student_id: studentId,
      answer_content: item.cleanAnswer,
    });
  }

  // 7. Insert all new submissions in ONE batched upsert that ignores duplicates
  const localAnalysesToInsert = [];
  const localProfileUpdates = [];

  if (newSubmissionRows.length > 0) {
    const { data: insertedSubs, error: insertError } = await supabaseAdmin
      .from('submissions')
      .upsert(newSubmissionRows, {
        onConflict: 'student_id,quiz_id,question_id',
        ignoreDuplicates: true,
      })
      .select('id, question_id, answer_content');

    if (insertError) {
      console.error('[processQuizSubmission] Failed to batch-insert submissions:', insertError);
      throw makeError(500, 'Failed to process your quiz submission. Please try again.', 'Failed to save quiz submissions.');
    }

    // 8. Grade locally where possible (blank, correct MCQ, invalid MCQ); queue the rest
    for (const sub of insertedSubs || []) {
      const question = questionById.get(sub.question_id);
      if (!question) continue;

      const localResult = tryGradeLocally({
        submission_id: sub.id,
        subject,
        topic: question.topic,
        difficulty: question.difficulty,
        question: question.content,
        correct_answer: question.correct_answer,
        student_answer: sub.answer_content,
        question_type: question.type,
        options: question.options || [],
        question_explanation: question.explanation || null,
        question_concept_id: question.concept_id ?? null,
      });

      if (localResult) {
        localAnalysesToInsert.push({
          submission_id: sub.id,
          is_correct: localResult.is_correct,
          root_gap: localResult.root_gap,
          explanation: localResult.explanation,
          next_step: localResult.next_step ?? null,
          teacher_report: localResult.teacher_report,
          confidence_score: localResult.confidence_score,
          concept_id: localResult.concept_id ?? null,
          concept_flagged: Boolean(localResult.concept_flagged),
          suggested_concept: localResult.suggested_concept ?? null,
        });
        jobsToInsert.push({ submission_id: sub.id, status: 'done' });
        localProfileUpdates.push({
          topic: question.topic,
          is_correct: localResult.is_correct,
        });
      } else {
        jobsToInsert.push({ submission_id: sub.id, status: 'pending' });
        pendingCount += 1;
      }
    }
  }

  // 9. Batch-insert locally graded analyses
  if (localAnalysesToInsert.length > 0) {
    const { error: aiInsertError } = await supabaseAdmin
      .from('ai_analyses')
      .upsert(localAnalysesToInsert, {
        onConflict: 'submission_id',
        ignoreDuplicates: true,
      });

    if (aiInsertError) {
      console.error('[processQuizSubmission] Failed to batch-insert local ai_analyses:', aiInsertError);
      throw makeError(500, 'Failed to process your quiz submission. Please try again.', 'Failed to save local grading results.');
    }
  }

  // 10. Batch-insert analysis_jobs (done for locally graded, pending for AI queue)
  if (jobsToInsert.length > 0) {
    const { error: jobsInsertError } = await supabaseAdmin
      .from('analysis_jobs')
      .upsert(jobsToInsert, {
        onConflict: 'submission_id',
        ignoreDuplicates: true,
      });

    if (jobsInsertError) {
      console.error('[processQuizSubmission] Failed to batch-insert analysis_jobs:', jobsInsertError);
      throw makeError(500, 'Failed to process your quiz submission. Please try again.', 'Failed to queue analysis jobs.');
    }
  }

  // 11. Defer best-effort student_profiles updates for locally graded submissions
  //     until AFTER the 202 response is sent so request latency is independent of
  //     quiz size. Trade-off: a process crash before afterResponse completes can
  //     skip a profile update, but it can never double-count one (submissions,
  //     ai_analyses, and 'done' analysis_jobs are already committed and idempotent).
  const afterResponse = async () => {
    if (localProfileUpdates.length === 0) return;

    let failedCount = 0;
    for (const item of localProfileUpdates) {
      try {
        await updateStudentProfile(studentId, subject, item.topic, item.is_correct);
      } catch {
        failedCount += 1;
      }
    }

    if (failedCount > 0) {
      console.error(
        `[processQuizSubmission] Deferred student_profiles updates had ${failedCount}/${localProfileUpdates.length} failure(s) for quiz ${quizId}.`
      );
    }
  };

  return {
    quiz_id: quizId,
    total: answers.length,
    pending: pendingCount,
    afterResponse,
  };
};

const DELAYED_JOB_AGE_MS = 60_000;

export const getSubmissionStatus = async (quizId, studentId) => {
  const { data: quiz, error: quizError } = await getActiveQuizById(
    quizId,
    'id, class_id, status'
  );

  if (quizError) {
    console.error('[submissionService.getSubmissionStatus] quiz DB error:', quizError);
    throw makeError(500, 'Failed to check quiz status. Please try again.');
  }

  if (!quiz || quiz.status === 'draft') {
    throw makeError(404, 'Quiz not found.');
  }

  await verifyStudentEnrollment(quiz.class_id, studentId);

  const [qqRes, submissionsRes] = await Promise.all([
    supabaseAdmin
      .from('quiz_questions')
      .select('question_id')
      .eq('quiz_id', quizId),
    supabaseAdmin
      .from('submissions')
      .select('id, question_id')
      .eq('student_id', studentId)
      .eq('quiz_id', quizId),
  ]);

  if (qqRes.error) {
    console.error('[submissionService.getSubmissionStatus] quiz_questions DB error:', qqRes.error);
    throw makeError(500, 'Failed to check quiz status. Please try again.');
  }

  if (submissionsRes.error) {
    console.error('[submissionService.getSubmissionStatus] submissions DB error:', submissionsRes.error);
    throw makeError(500, 'Failed to check quiz status. Please try again.');
  }

  const { activeIds: activeQuestionIds, error: activeQErr } = await filterActiveQuestionIds(
    (qqRes.data || []).map((row) => row.question_id)
  );
  if (activeQErr) {
    console.error('[submissionService.getSubmissionStatus] active questions DB error:', activeQErr);
    throw makeError(500, 'Failed to check quiz status. Please try again.');
  }

  const total = activeQuestionIds.size;
  const submissions = (submissionsRes.data || []).filter((s) =>
    activeQuestionIds.has(s.question_id)
  );
  const submitted = submissions.length;

  if (submitted === 0) {
    return {
      total,
      submitted: 0,
      done: 0,
      failed: 0,
      pending: 0,
      completed: false,
      delayed: false,
    };
  }

  const submissionIds = submissions.map((s) => s.id);

  const [jobsRes, analysesRes] = await Promise.all([
    supabaseAdmin
      .from('analysis_jobs')
      .select('submission_id, status, created_at, updated_at')
      .in('submission_id', submissionIds),
    supabaseAdmin
      .from('ai_analyses')
      .select('submission_id, root_gap, confidence_score')
      .in('submission_id', submissionIds),
  ]);

  if (jobsRes.error) {
    console.error('[submissionService.getSubmissionStatus] analysis_jobs DB error:', jobsRes.error);
    throw makeError(500, 'Failed to check quiz status. Please try again.');
  }

  if (analysesRes.error) {
    console.error('[submissionService.getSubmissionStatus] ai_analyses DB error:', analysesRes.error);
    throw makeError(500, 'Failed to check quiz status. Please try again.');
  }

  const jobBySubId = new Map((jobsRes.data || []).map((j) => [j.submission_id, j]));
  const analysisBySubId = new Map((analysesRes.data || []).map((a) => [a.submission_id, a]));

  let done = 0;
  let failed = 0;
  let pending = 0;
  let hasStalePendingJob = false;
  const nowMs = Date.now();

  for (const sub of submissions) {
    const job = jobBySubId.get(sub.id);
    if (job) {
      if (job.status === 'done') {
        done += 1;
      } else if (job.status === 'failed') {
        failed += 1;
      } else {
        // 'pending' or 'processing'
        pending += 1;
        const jobTimeMs = Date.parse(job.created_at || job.updated_at || '');
        if (Number.isFinite(jobTimeMs) && nowMs - jobTimeMs >= DELAYED_JOB_AGE_MS) {
          hasStalePendingJob = true;
        }
      }
      continue;
    }

    // Fallback when a legacy/seeded submission has no analysis_jobs row
    const analysis = analysisBySubId.get(sub.id);
    if (analysis && isUsableAnalysis(analysis)) {
      done += 1;
    } else if (analysis) {
      failed += 1;
    } else {
      pending += 1;
    }
  }

  const aiHealth = getAiHealth();
  const delayed = pending > 0 && (hasStalePendingJob || aiHealth.state !== 'ok');

  return {
    total,
    submitted,
    done,
    failed,
    pending,
    completed: submitted > 0 && pending === 0,
    delayed,
  };
};

export const getStudentQuizResults = async (quizId, studentId) => {
  const { data: quiz, error: quizError } = await getActiveQuizById(
    quizId,
    'id, class_id, status'
  );

  if (quizError) {
    console.error('[submissionService.getStudentQuizResults] quiz DB error:', quizError);
    throw makeError(500, 'Failed to load your quiz results. Please try again.');
  }

  if (!quiz || quiz.status === 'draft') {
    throw makeError(404, 'Quiz not found.');
  }

  await verifyStudentEnrollment(quiz.class_id, studentId);

  // 1. Fetch quiz questions in quiz position order
  const { data: links, error: linksError } = await supabaseAdmin
    .from('quiz_questions')
    .select('question_id, position')
    .eq('quiz_id', quizId)
    .order('position', { ascending: true });

  if (linksError) {
    console.error('[submissionService.getStudentQuizResults] quiz_questions DB error:', linksError);
    throw makeError(500, 'Failed to load your quiz results. Please try again.');
  }

  if (!links || links.length === 0) {
    return [];
  }

  const questionIds = links.map((l) => l.question_id);

  // 2. Fetch active questions (never select correct_answer) and this student's quiz submissions
  const [questionsRes, submissionsRes] = await Promise.all([
    activeQuestionsQuery('id, topic, type, content, concept_id').in('id', questionIds),
    supabaseAdmin
      .from('submissions')
      .select('id, question_id, answer_content')
      .eq('student_id', studentId)
      .eq('quiz_id', quizId),
  ]);

  if (questionsRes.error) {
    console.error('[submissionService.getStudentQuizResults] questions DB error:', questionsRes.error);
    throw makeError(500, 'Failed to load your quiz results. Please try again.');
  }

  if (submissionsRes.error) {
    console.error('[submissionService.getStudentQuizResults] submissions DB error:', submissionsRes.error);
    throw makeError(500, 'Failed to load your quiz results. Please try again.');
  }

  const submissions = submissionsRes.data || [];
  if (submissions.length === 0) {
    return [];
  }

  const submissionIds = submissions.map((s) => s.id);

  // 3. Fetch student-safe AI analyses (strictly excluding teacher_report) and job statuses
  const [analysesRes, jobsRes] = await Promise.all([
    supabaseAdmin
      .from('ai_analyses')
      .select('submission_id, is_correct, root_gap, explanation, next_step, confidence_score, concept_id')
      .in('submission_id', submissionIds),
    supabaseAdmin
      .from('analysis_jobs')
      .select('submission_id, status')
      .in('submission_id', submissionIds),
  ]);

  if (analysesRes.error) {
    console.error('[submissionService.getStudentQuizResults] ai_analyses DB error:', analysesRes.error);
    throw makeError(500, 'Failed to load your quiz results. Please try again.');
  }

  if (jobsRes.error) {
    console.error('[submissionService.getStudentQuizResults] analysis_jobs DB error:', jobsRes.error);
    throw makeError(500, 'Failed to load your quiz results. Please try again.');
  }

  const questionById = new Map((questionsRes.data || []).map((q) => [q.id, q]));
  const submissionByQuestionId = new Map(submissions.map((s) => [s.question_id, s]));
  const analysisBySubmissionId = new Map((analysesRes.data || []).map((a) => [a.submission_id, a]));
  const jobBySubmissionId = new Map((jobsRes.data || []).map((j) => [j.submission_id, j]));

  // 4. Batch-load concept names in ONE query for all referenced concept_ids
  const conceptIdsToFetch = new Set();
  for (const link of links) {
    const question = questionById.get(link.question_id);
    if (!question) continue;
    const submission = submissionByQuestionId.get(question.id);
    if (!submission) continue;
    const analysis = analysisBySubmissionId.get(submission.id);
    const effectiveConceptId = analysis?.concept_id ?? question.concept_id ?? null;
    if (effectiveConceptId) {
      conceptIdsToFetch.add(effectiveConceptId);
    }
  }

  const conceptNameById = new Map();
  if (conceptIdsToFetch.size > 0) {
    const { data: conceptRows, error: conceptsError } = await supabaseAdmin
      .from('concepts')
      .select('id, name')
      .in('id', [...conceptIdsToFetch]);

    if (conceptsError) {
      console.error('[submissionService.getStudentQuizResults] concepts DB error:', conceptsError);
      throw makeError(500, 'Failed to load your quiz results. Please try again.');
    }

    for (const c of conceptRows || []) {
      conceptNameById.set(c.id, c.name);
    }
  }

  const results = [];
  for (const link of links) {
    const question = questionById.get(link.question_id);
    if (!question) continue;

    const submission = submissionByQuestionId.get(question.id);
    if (!submission) continue;

    const analysis = analysisBySubmissionId.get(submission.id);
    const job = jobBySubmissionId.get(submission.id);

    let status;
    if (job) {
      status = job.status === 'processing' ? 'pending' : job.status;
    } else if (analysis && isUsableAnalysis(analysis)) {
      status = 'done';
    } else if (analysis) {
      status = 'failed';
    } else {
      status = 'pending';
    }

    const analysisAvailable = status === 'done' && Boolean(analysis) && isUsableAnalysis(analysis);

    if (analysisAvailable) {
      const effectiveConceptId = analysis.concept_id ?? question.concept_id ?? null;
      results.push({
        question_id: question.id,
        question_text: question.content,
        question_type: question.type,
        topic: question.topic,
        student_answer: submission.answer_content,
        status: 'done',
        analysis_available: true,
        is_correct: analysis.is_correct,
        root_gap: analysis.root_gap,
        concept_name: effectiveConceptId ? (conceptNameById.get(effectiveConceptId) ?? null) : null,
        explanation: analysis.explanation,
        next_step: analysis.next_step ?? null,
        confidence_score:
          analysis.confidence_score !== null && analysis.confidence_score !== undefined
            ? Number(analysis.confidence_score)
            : null,
      });
    } else {
      results.push({
        question_id: question.id,
        question_text: question.content,
        question_type: question.type,
        topic: question.topic,
        student_answer: submission.answer_content,
        status,
        analysis_available: false,
        is_correct: null,
        root_gap: null,
        concept_name: null,
        explanation: null,
        next_step: null,
        confidence_score: null,
      });
    }
  }

  return results;
};
