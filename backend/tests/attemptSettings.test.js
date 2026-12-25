import { describe, expect, it } from 'vitest';
import { validateCreateQuizInput, validateUpdateQuizInput } from '../validators/quizValidators.js';
import { validateQuizSubmission } from '../validators/submissionValidators.js';
import { selectInsightAttempts } from '../services/insightAttempts.js';

const uuid = '11111111-1111-4111-8111-111111111111';

describe('attempt settings', () => {
  it('accepts settings on create and patch and validates their bounds', () => {
    expect(validateCreateQuizInput({
      class_id: uuid, title: 'Quiz', max_attempts: 10, show_correct_after: 'submitted',
    }).data).toMatchObject({ max_attempts: 10, show_correct_after: 'submitted' });
    expect(validateUpdateQuizInput({ max_attempts: 2, show_correct_after: 'never' }).isValid).toBe(true);
    for (const value of [0, 11, 1.5, '2', null]) {
      expect(validateUpdateQuizInput({ max_attempts: value }).isValid).toBe(false);
    }
    expect(validateUpdateQuizInput({ show_correct_after: 'always' }).isValid).toBe(false);
    expect(validateQuizSubmission({
      quiz_id: uuid, attempt_number: 11, answers: [{ question_id: uuid }],
    }).isValid).toBe(false);
  });

  it('selects first, latest, and best attempts per student and quiz with latest ties', () => {
    const rows = [
      { id: 'a', student_id: 's', quiz_id: 'q', attempt_number: 1 },
      { id: 'b', student_id: 's', quiz_id: 'q', attempt_number: 2 },
      { id: 'c', student_id: 's', quiz_id: 'q', attempt_number: 3 },
    ];
    const analyses = [
      { submission_id: 'a', is_correct: true },
      { submission_id: 'b', is_correct: true },
      { submission_id: 'c', is_correct: false },
    ];
    expect(selectInsightAttempts(rows, analyses, 'first').map(r => r.id)).toEqual(['a']);
    expect(selectInsightAttempts(rows, analyses).map(r => r.id)).toEqual(['c']);
    expect(selectInsightAttempts(rows, analyses, 'best').map(r => r.id)).toEqual(['b']);
  });
});
