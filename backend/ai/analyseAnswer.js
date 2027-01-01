// backend/ai/analyseAnswer.js
// Main AI diagnostic function invoked by the analysis worker (and tryGradeLocally by submissionService).

import { getProvider } from './providers/index.js';
import { gradeMcq } from './gradeMcq.js';
import { assignConceptCodes, mapConcept } from './conceptMapping.js';

const MCQ_CORRECT_EXPLANATION = 'Correct — well done.';
const MCQ_CORRECT_TEACHER_REPORT = 'Answered correctly (graded automatically).';

const MCQ_INVALID_EXPLANATION = "That answer wasn't one of the options.";
const MCQ_INVALID_TEACHER_REPORT =
  'The submitted answer did not match any of the question options (graded automatically as incorrect).';

const MCQ_WRONG_FALLBACK_EXPLANATION =
  "That wasn't the right option this time. Take another look at this topic with your teacher.";
const MCQ_WRONG_FALLBACK_TEACHER_REPORT =
  'Graded automatically as incorrect. AI diagnosis was unavailable for this answer.';

/**
 * Attempts to grade a submission deterministically without calling an AI provider.
 * Covers blank answers, correct MCQs, and invalid MCQs (option not in list).
 * Returns a full analysis object when no AI call is needed, or null otherwise.
 *
 * @param {Object} submission
 * @returns {Object|null}
 */
function tryGradeLocally(submission) {
  const submission_id = submission?.submission_id ?? null;
  const questionConceptId = submission?.question_concept_id ?? null;

  // Guard: handle empty or blank student answers first
  if (!submission?.student_answer || String(submission.student_answer).trim() === '') {
    return {
      submission_id,
      is_correct:        false,
      root_gap:          'No answer submitted',
      explanation:       'It looks like you did not submit an answer. Give it a try — there are no wrong attempts!',
      next_step:         'Try writing down what you know about this topic, even if you are unsure.',
      teacher_report:    'Student submitted a blank answer. No diagnostic possible. Follow up to check if there was a technical issue or if the student chose not to attempt the question.',
      confidence_score:  1.00,
      concept_id:        questionConceptId,
      concept_flagged:   false,
      suggested_concept: null,
    };
  }

  if (submission.question_type === 'mcq') {
    const verdict = gradeMcq({
      studentAnswer: submission.student_answer,
      correctAnswer: submission.correct_answer,
      options: submission.options,
    });

    if (verdict === 'correct') {
      return {
        submission_id,
        is_correct:        true,
        root_gap:          null,
        explanation:       MCQ_CORRECT_EXPLANATION,
        next_step:         null,
        teacher_report:    MCQ_CORRECT_TEACHER_REPORT,
        confidence_score:  1.00,
        concept_id:        questionConceptId,
        concept_flagged:   false,
        suggested_concept: null,
      };
    }

    if (verdict === 'invalid') {
      return {
        submission_id,
        is_correct:        false,
        root_gap:          null,
        explanation:       MCQ_INVALID_EXPLANATION,
        next_step:         null,
        teacher_report:    MCQ_INVALID_TEACHER_REPORT,
        confidence_score:  1.00,
        concept_id:        questionConceptId,
        concept_flagged:   false,
        suggested_concept: null,
      };
    }
  }

  return null;
}

/**
 * Strips transient `concept_code` from parsed provider results and attaches
 * mapped `concept_id`, `concept_flagged`, and `suggested_concept`.
 */
function finalizeProviderResult({
  submission_id,
  rawResult,
  forceIncorrect = false,
  questionConceptId = null,
  codeToId,
  hasList,
}) {
  const { concept_code, suggested_concept, ...rest } = rawResult;
  const isCorrect = forceIncorrect ? false : Boolean(rest.is_correct);

  const mapped = isCorrect
    ? {
        concept_id: questionConceptId,
        concept_flagged: false,
        suggested_concept: null,
      }
    : mapConcept({
        code: concept_code ?? null,
        suggested: suggested_concept ?? null,
        codeToId,
        hasList,
      });

  return {
    submission_id,
    ...rest,
    is_correct: isCorrect,
    concept_id: mapped.concept_id,
    concept_flagged: mapped.concept_flagged,
    suggested_concept: mapped.suggested_concept,
  };
}

/**
 * Analyses a student's answer and returns a diagnostic result.
 *
 * @param {Object} submission
 * @param {string} [submission.submission_id]       - Optional submission UUID, passed through untouched in the result.
 * @param {string} submission.subject               - e.g. 'Mathematics'
 * @param {string} submission.topic                 - e.g. 'Linear Equations'
 * @param {string} submission.difficulty            - 'easy' | 'medium' | 'hard'
 * @param {string} submission.question              - Full question text
 * @param {string} submission.correct_answer        - Teacher's correct answer / model answer
 * @param {string} submission.student_answer        - What the student wrote
 * @param {string} submission.question_type         - 'mcq' | 'short' | 'long' | 'math'
 * @param {Array}  submission.options               - MCQ only: array of 4 option strings [A, B, C, D]
 * @param {string} [submission.question_concept_id] - Optional concept UUID the question tests
 * @param {Object} [submission.concept_context]     - Optional { concepts, byId, prerequisitesById } from loadConceptContext
 *
 * @returns {Object} { submission_id, is_correct, root_gap, explanation, next_step, teacher_report, confidence_score, concept_id, concept_flagged, suggested_concept }
 */
async function analyseAnswer(submission, opts) {
  const VALID_TYPES = ['mcq', 'short', 'long', 'math'];
  const VALID_DIFFICULTIES = ['easy', 'medium', 'hard'];

  // FIX: Extract submission_id so all return paths have it defined
  const submission_id = submission.submission_id ?? null;
  const questionConceptId = submission.question_concept_id ?? null;

  // Validate required fields
  const required = ['subject', 'topic', 'difficulty', 'question',
                    'correct_answer', 'student_answer', 'question_type'];
  for (const field of required) {
    if (submission[field] === undefined || submission[field] === null) {
      throw new Error(`Missing required field: ${field}`);
    }
  }

  // Validate question type
  if (!VALID_TYPES.includes(submission.question_type)) {
    throw new Error(`Invalid question_type: ${submission.question_type}`);
  }

  // Validate difficulty
  if (!VALID_DIFFICULTIES.includes(submission.difficulty)) {
    throw new Error(`Invalid difficulty: ${submission.difficulty}`);
  }

  // MCQ must have exactly 4 options
  if (submission.question_type === 'mcq') {
    if (!Array.isArray(submission.options) || submission.options.length !== 4) {
      throw new Error('MCQ submissions must include exactly 4 options');
    }
  }

  // Fast path: deterministic local grading (blank, MCQ correct, MCQ invalid)
  const localResult = tryGradeLocally(submission);
  if (localResult) {
    return localResult;
  }

  // Assign deterministic short codes (C1, C2, ...) per request when concept_context has concepts
  const { hasList, entries, codeToId, entryById } = assignConceptCodes(submission.concept_context);
  let providerInput = submission;
  if (hasList) {
    const questionConcept =
      questionConceptId && entryById.has(questionConceptId)
        ? entryById.get(questionConceptId)
        : null;
    const { concept_context: _ctx, question_concept_id: _qcid, ...safeSubmission } = submission;
    providerInput = {
      ...safeSubmission,
      concept_list: entries,
      ...(questionConcept ? { question_concept: questionConcept } : {}),
    };
  }

  const callOpts = opts && typeof opts === 'object' ? opts : undefined;

  // MCQ path for remaining non-local verdicts ('incorrect' or 'ungradable')
  if (submission.question_type === 'mcq') {
    const verdict = gradeMcq({
      studentAnswer: submission.student_answer,
      correctAnswer: submission.correct_answer,
      options: submission.options,
    });

    if (verdict === 'ungradable') {
      console.warn(
        '[AI Engine] Ungradable MCQ: correct_answer matched none of the options; falling back to AI grading.'
      );
    } else if (verdict === 'incorrect') {
      try {
        const provider = getProvider();
        const mcqPayload = { ...providerInput, known_is_correct: false };
        const result = callOpts
          ? await provider.analyse(mcqPayload, callOpts)
          : await provider.analyse(mcqPayload);

        // Deterministic verdict cannot be flipped by the AI model
        return finalizeProviderResult({
          submission_id,
          rawResult: result,
          forceIncorrect: true,
          questionConceptId,
          codeToId,
          hasList,
        });
      } catch (err) {
        console.error('[AI Engine] Error analysing submission:', err.message);

        const fallback = {
          submission_id,
          is_correct:        false,
          root_gap:          null,
          explanation:       MCQ_WRONG_FALLBACK_EXPLANATION,
          next_step:         null,
          teacher_report:    MCQ_WRONG_FALLBACK_TEACHER_REPORT,
          confidence_score:  1.00,
          concept_id:        questionConceptId,
          concept_flagged:   false,
          suggested_concept: null,
          ai_failed: true,
        };
        Object.defineProperties(fallback, {
          ai_error_status: { value: typeof err?.status === 'number' ? err.status : null },
          ai_retry_after_seconds: { value: err?.retryAfterSeconds ?? null },
          ai_error_name: { value: err?.name ?? null },
          ai_error_kind: { value: 'provider' },
          ai_error_reason: { value: 'AI analysis failed' },
        });
        return fallback;
      }
    }
  }

  try {
    // Delegate prompt building, model call (with retries), and response parsing to the AI provider
    const provider = getProvider();
    const result = callOpts
      ? await provider.analyse(providerInput, callOpts)
      : await provider.analyse(providerInput);

    return finalizeProviderResult({
      submission_id,
      rawResult: result,
      forceIncorrect: false,
      questionConceptId,
      codeToId,
      hasList,
    });

  } catch (err) {
    // Log generic error message only — never expose raw details to frontend
    console.error('[AI Engine] Error analysing submission:', err.message);

    const fallback = {
      submission_id,
      is_correct:        false,
      root_gap:          'Unable to diagnose — AI engine error',
      explanation:       'We could not analyse your answer right now. Your teacher has been notified.',
      next_step:         null,
      teacher_report:    'AI engine failed to analyse this submission. Please try again or contact support.',
      confidence_score:  0.00,
      concept_id:        null,
      concept_flagged:   false,
      suggested_concept: null,
      ai_failed:         true,
    };

    // Attach non-enumerable provider error metadata for the background worker
    // (retry classification & 4xx config-error logging) without altering the
    // enumerable shape of the diagnostic object.
    Object.defineProperty(fallback, 'ai_error_status', {
      value: typeof err?.status === 'number' ? err.status : null,
      enumerable: false,
    });
    Object.defineProperty(fallback, 'ai_retry_after_seconds', {
      value:
        typeof err?.retryAfterSeconds === 'number' && Number.isFinite(err.retryAfterSeconds)
          ? err.retryAfterSeconds
          : null,
      enumerable: false,
    });
    Object.defineProperty(fallback, 'ai_error_name', {
      value: typeof err?.name === 'string' ? err.name : null,
      enumerable: false,
    });
    Object.defineProperty(fallback, 'ai_error_kind', {
      value: err?.providerError || typeof err?.status === 'number' ||
        /timeout|network/i.test(String(err?.message || '')) ||
        err?.name === 'AiBusyError' || err?.name === 'AiUnavailableError'
        ? 'provider'
        : 'analysis',
      enumerable: false,
    });
    Object.defineProperty(fallback, 'ai_error_reason', {
      value:
        typeof err?.status === 'number'
          ? `AI provider error (status ${err.status})`
          : /timeout/i.test(String(err?.message || ''))
            ? 'AI provider timeout'
            : /network/i.test(String(err?.message || ''))
              ? 'AI provider network error'
              : 'AI analysis failed',
      enumerable: false,
    });

    return fallback;
  }
}

export {
  analyseAnswer,
  tryGradeLocally,
  MCQ_CORRECT_EXPLANATION,
  MCQ_CORRECT_TEACHER_REPORT,
  MCQ_INVALID_EXPLANATION,
  MCQ_INVALID_TEACHER_REPORT,
  MCQ_WRONG_FALLBACK_EXPLANATION,
  MCQ_WRONG_FALLBACK_TEACHER_REPORT,
};
