import { isValidUUID } from './classValidators.js';

export const validateQuizSubmission = (body) => {
  if (!body || typeof body !== 'object') {
    return { isValid: false, error: 'No answers were submitted. Please try again.' };
  }

  const { quiz_id, answers } = body;
  if (Object.hasOwn(body, 'attempt_number') &&
      (!Number.isInteger(body.attempt_number) || body.attempt_number < 1 || body.attempt_number > 10)) {
    return { isValid: false, error: 'attempt_number must be an integer between 1 and 10.' };
  }

  if (!quiz_id || typeof quiz_id !== 'string' || !isValidUUID(quiz_id.trim())) {
    return { isValid: false, error: 'A valid quiz ID is required.' };
  }

  if (!answers || !Array.isArray(answers) || answers.length === 0) {
    return { isValid: false, error: 'No answers were submitted. Please try again.' };
  }

  if (answers.length > 50) {
    return { isValid: false, error: 'Too many answers in one submission.' };
  }

  for (let i = 0; i < answers.length; i++) {
    const ans = answers[i];
    if (!ans || typeof ans !== 'object') {
      return { isValid: false, error: 'One or more answers have an invalid format.' };
    }
    if (!ans.question_id || typeof ans.question_id !== 'string' || !isValidUUID(ans.question_id.trim())) {
      return { isValid: false, error: 'One or more answers are missing a valid question ID.' };
    }
    if (ans.answer_content !== undefined && typeof ans.answer_content !== 'string') {
      return { isValid: false, error: 'One or more answers have an invalid format.' };
    }
    const content = typeof ans.answer_content === 'string' ? ans.answer_content.trim() : '';
    if (content.length > 2000) {
      return { isValid: false, error: 'One or more answers exceed the 2000 character limit.' };
    }
  }

  return {
    isValid: true,
    data: {
      quiz_id: quiz_id.trim(),
      answers,
      attempt_number: body.attempt_number,
    },
  };
};
