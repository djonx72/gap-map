// backend/ai/analyseAnswer.js
// Main AI diagnostic function invoked by submissionService.processQuizSubmission.

import { buildPrompt }   from './buildPrompt.js';
import { callGemini }    from './geminiClient.js';
import { parseResponse } from './parseResponse.js';

/**
 * Analyses a student's answer and returns a diagnostic result.
 *
 * @param {Object} submission
 * @param {string} [submission.submission_id] - Optional submission UUID, passed through untouched in the result.
 * @param {string} submission.subject        - e.g. 'Mathematics'
 * @param {string} submission.topic          - e.g. 'Linear Equations'
 * @param {string} submission.difficulty     - 'easy' | 'medium' | 'hard'
 * @param {string} submission.question       - Full question text
 * @param {string} submission.correct_answer - Teacher's correct answer / model answer
 * @param {string} submission.student_answer - What the student wrote
 * @param {string} submission.question_type  - 'mcq' | 'short' | 'long' | 'math'
 * @param {Array}  submission.options        - MCQ only: array of 4 option strings [A, B, C, D]
 *
 * @returns {Object} { submission_id, is_correct, root_gap, explanation, teacher_report, confidence_score }
 */
async function analyseAnswer(submission) {
  const VALID_TYPES = ['mcq', 'short', 'long', 'math'];
  const VALID_DIFFICULTIES = ['easy', 'medium', 'hard'];

  // FIX: Extract submission_id so all return paths have it defined
  const submission_id = submission.submission_id ?? null;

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

  // Guard: handle empty or blank student answers before hitting the API
  if (!submission.student_answer || submission.student_answer.trim() === '') {
    return {
      submission_id,
      is_correct:       false,
      root_gap:         'No answer submitted',
      explanation:      'It looks like you did not submit an answer. Give it a try — there are no wrong attempts!',
      next_step:        'Try writing down what you know about this topic, even if you are unsure.',
      teacher_report:   'Student submitted a blank answer. No diagnostic possible. Follow up to check if there was a technical issue or if the student chose not to attempt the question.',
      confidence_score: 1.00
    };
  }

  try {
    // Step 1: Build the prompt (type-aware)
    const { systemPrompt, userMessage } = buildPrompt(submission);

    // Step 2: Call Gemini
    const rawResponse = await callGemini(systemPrompt, userMessage);

    // Step 3: Parse and validate the response
    const result = parseResponse(rawResponse);

    return { submission_id, ...result };

  } catch (err) {
    // Log full error internally — never expose to frontend
    console.error('[AI Engine] Error analysing submission:', err.message);

    return {
      submission_id,
      is_correct:       false,
      root_gap:         'Unable to diagnose — AI engine error',
      explanation:      'We could not analyse your answer right now. Your teacher has been notified.',
      next_step:        null,
      teacher_report:   'AI engine failed to analyse this submission. Please try again or contact support.',
      confidence_score: 0.00
    };
  }
}

export { analyseAnswer };