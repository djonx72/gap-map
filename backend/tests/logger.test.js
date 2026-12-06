import { describe, it, expect } from 'vitest';
import { redactSensitive } from '../middleware/logger.js';

describe('redactSensitive', () => {
  it('recursively redacts sensitive keys in nested objects and arrays without mutating input', () => {
    const input = {
      class_id: 'cls-1',
      password: 'secret-password',
      answers: [
        { question_id: 'q1', answer_content: 'Student private answer 1' },
        { question_id: 'q2', answer_content: 'Student private answer 2' },
      ],
      nested: {
        email: 'student@school.edu',
        teacher_report: 'Private diagnostic note',
        safe_field: 'ok',
      },
    };

    const redacted = redactSensitive(input);

    expect(redacted.class_id).toBe('cls-1');
    expect(redacted.password).toBe('[REDACTED]');
    expect(redacted.answers[0]).toEqual({ question_id: 'q1', answer_content: '[REDACTED]' });
    expect(redacted.answers[1]).toEqual({ question_id: 'q2', answer_content: '[REDACTED]' });
    expect(redacted.nested).toEqual({
      email: '[REDACTED]',
      teacher_report: '[REDACTED]',
      safe_field: 'ok',
    });

    // Original object untouched
    expect(input.password).toBe('secret-password');
    expect(input.answers[0].answer_content).toBe('Student private answer 1');
  });
});
