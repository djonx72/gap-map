import { describe, it, expect } from 'vitest';
import { validateCreateProfileInput } from '../validators/authValidators.js';
import {
  isValidUUID,
  validateCreateClassInput,
  validateJoinClassInput,
} from '../validators/classValidators.js';
import { validateCreateQuestionInput } from '../validators/questionValidators.js';
import { validateQuizSubmission } from '../validators/submissionValidators.js';
import {
  validateCreateQuizInput,
  validateUpdateQuizInput,
  validateAddQuizQuestionInput,
} from '../validators/quizValidators.js';

const VALID_UUID = 'a1b2c3d4-e5f6-4890-abcd-ef1234567890';

describe('authValidators', () => {
  it('accepts valid input and strips HTML tags from full_name', () => {
    const res = validateCreateProfileInput({
      id: VALID_UUID,
      full_name: '  <b>Ms. Amara Osei</b>  ',
      role: 'teacher',
      school_code: '  WEST-1A ',
    });

    expect(res).toEqual({
      isValid: true,
      data: {
        id: VALID_UUID,
        full_name: 'Ms. Amara Osei',
        role: 'teacher',
        school_code: 'WEST-1A',
      },
    });
  });

  it('rejects null/missing body, invalid UUID, invalid role, and bad school code', () => {
    expect(validateCreateProfileInput(null).isValid).toBe(false);
    expect(
      validateCreateProfileInput({
        id: 'not-a-uuid',
        full_name: 'Alice',
        role: 'student',
        school_code: 'WEST-1A',
      })
    ).toEqual({ isValid: false, error: 'Invalid user ID format' });

    expect(
      validateCreateProfileInput({
        id: VALID_UUID,
        full_name: 'Alice',
        role: 'admin',
        school_code: 'WEST-1A',
      })
    ).toEqual({ isValid: false, error: 'Invalid role' });

    expect(
      validateCreateProfileInput({
        id: VALID_UUID,
        full_name: 'Alice',
        role: 'student',
        school_code: 'WEST 1A!',
      }).isValid
    ).toBe(false);
  });
});

describe('classValidators', () => {
  it('validates UUIDs accurately', () => {
    expect(isValidUUID(VALID_UUID)).toBe(true);
    expect(isValidUUID('12345')).toBe(false);
    expect(isValidUUID(null)).toBe(false);
  });

  it('validates createClass and joinClass inputs', () => {
    expect(validateCreateClassInput({ name: '  JHS 2A ', subject: ' Math ', class_level: 'jhs_2' })).toEqual({
      isValid: true,
      data: { name: 'JHS 2A', subject: 'Math', class_level: 'jhs_2' },
    });
    expect(validateCreateClassInput(null).isValid).toBe(false);

    expect(validateJoinClassInput({ class_code: ' x7k2p9 ' })).toEqual({
      isValid: true,
      data: { class_code: 'X7K2P9' },
    });
    expect(validateJoinClassInput({ class_code: 'BAD' }).isValid).toBe(false);
  });
});

describe('questionValidators', () => {
  const baseQuestion = {
    class_id: VALID_UUID,
    topic: 'Fractions',
    type: 'mcq',
    difficulty: 'easy',
    content: 'What is 1/2 + 1/4?',
    correct_answer: '3/4',
    options: ['1/4', '1/2', '3/4', '1'],
  };

  it('accepts a valid MCQ question', () => {
    const res = validateCreateQuestionInput(baseQuestion);
    expect(res.isValid).toBe(true);
    expect(res.data.options).toEqual(['1/4', '1/2', '3/4', '1']);
  });

  it('rejects a non-UUID class_id', () => {
    const res = validateCreateQuestionInput({ ...baseQuestion, class_id: 'not-a-uuid' });
    expect(res).toEqual({ isValid: false, error: 'Invalid class ID.' });
  });

  it('rejects MCQ when correct_answer does not match any option', () => {
    const res = validateCreateQuestionInput({ ...baseQuestion, correct_answer: '5/4' });
    expect(res.isValid).toBe(false);
  });
});

describe('submissionValidators', () => {
  it('accepts valid quiz submission payloads with quiz_id', () => {
    const res = validateQuizSubmission({
      quiz_id: VALID_UUID,
      answers: [{ question_id: VALID_UUID, answer_content: 'x = 4' }],
    });
    expect(res.isValid).toBe(true);
  });

  it('rejects null body, missing/invalid quiz_id, non-object answer entries, non-UUID question_id, and oversized answers', () => {
    expect(validateQuizSubmission(null).isValid).toBe(false);
    expect(validateQuizSubmission({ answers: [{ question_id: VALID_UUID, answer_content: '4' }] }).isValid).toBe(false);
    expect(validateQuizSubmission({ quiz_id: 'not-a-uuid', answers: [{ question_id: VALID_UUID, answer_content: '4' }] }).isValid).toBe(false);
    expect(validateQuizSubmission({ quiz_id: VALID_UUID, answers: [] }).isValid).toBe(false);
    expect(validateQuizSubmission({ quiz_id: VALID_UUID, answers: [null] }).isValid).toBe(false);
    expect(
      validateQuizSubmission({
        quiz_id: VALID_UUID,
        answers: [{ question_id: 'not-a-uuid', answer_content: '4' }],
      }).isValid
    ).toBe(false);
    expect(
      validateQuizSubmission({
        quiz_id: VALID_UUID,
        answers: [{ question_id: VALID_UUID, answer_content: 'a'.repeat(2001) }],
      }).isValid
    ).toBe(false);
  });
});

describe('quizValidators', () => {
  it('validates create quiz inputs', () => {
    expect(
      validateCreateQuizInput({ class_id: VALID_UUID, title: '  Week 1 Quiz  ', due_at: '2026-12-31T23:59:00Z' })
    ).toEqual({
      isValid: true,
      data: {
        class_id: VALID_UUID,
        title: 'Week 1 Quiz',
        due_at: '2026-12-31T23:59:00.000Z',
      },
    });
    expect(validateCreateQuizInput({ class_id: 'bad', title: 'Quiz 1' }).isValid).toBe(false);
    expect(validateCreateQuizInput({ class_id: VALID_UUID, title: '   ' }).isValid).toBe(false);
    expect(validateCreateQuizInput({ class_id: VALID_UUID, title: 'x'.repeat(151) }).isValid).toBe(false);
    expect(validateCreateQuizInput({ class_id: VALID_UUID, title: 'Quiz 1', due_at: 'not-a-date' }).isValid).toBe(false);
  });

  it('validates update quiz and add-question inputs', () => {
    expect(validateUpdateQuizInput({}).isValid).toBe(false);
    expect(validateUpdateQuizInput({ title: 'Renamed', due_at: null, status: 'published' })).toEqual({
      isValid: true,
      data: { title: 'Renamed', due_at: null, status: 'published' },
    });
    expect(validateUpdateQuizInput({ status: 'archived' }).isValid).toBe(false);
    expect(validateAddQuizQuestionInput({ question_id: VALID_UUID })).toEqual({
      isValid: true,
      data: { question_id: VALID_UUID },
    });
    expect(validateAddQuizQuestionInput({ question_id: 'bad' }).isValid).toBe(false);
  });
});
