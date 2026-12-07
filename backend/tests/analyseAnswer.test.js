import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockProvider = {
  name: 'mock-gemini',
  analyse: vi.fn(),
  generateJson: vi.fn(),
  generateQuestions: vi.fn(),
};

vi.mock('../ai/providers/index.js', () => ({
  getProvider: vi.fn(() => mockProvider),
  resetProviderForTests: vi.fn(),
}));

import { analyseAnswer } from '../ai/analyseAnswer.js';
import { FALLBACK_ROOT_GAP_PREFIX } from '../services/insightsCalculations.js';

const validSubmission = {
  submission_id: 'sub-123',
  subject: 'Mathematics',
  topic: 'Linear Equations',
  difficulty: 'medium',
  question: 'Solve for x: 2x + 3 = 11',
  correct_answer: 'x = 4',
  student_answer: 'x = 7',
  question_type: 'short',
};

const mockParsedResult = {
  is_correct: false,
  root_gap: 'Inverse operations',
  explanation: 'You added 3 instead of subtracting 3 from both sides.',
  next_step: null,
  teacher_report: 'Student misapplied inverse operations on the constant term.',
  confidence_score: 0.95,
};

describe('analyseAnswer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('input validation', () => {
    it.each([
      'subject',
      'topic',
      'difficulty',
      'question',
      'correct_answer',
      'student_answer',
      'question_type',
    ])('throws when required field "%s" is missing (undefined)', async (field) => {
      const submission = { ...validSubmission };
      delete submission[field];

      await expect(analyseAnswer(submission)).rejects.toThrow(
        `Missing required field: ${field}`
      );
      expect(mockProvider.analyse).not.toHaveBeenCalled();
    });

    it('throws when a required field is null', async () => {
      await expect(
        analyseAnswer({ ...validSubmission, topic: null })
      ).rejects.toThrow('Missing required field: topic');
      expect(mockProvider.analyse).not.toHaveBeenCalled();
    });

    it('throws for an invalid question_type', async () => {
      await expect(
        analyseAnswer({ ...validSubmission, question_type: 'essay' })
      ).rejects.toThrow('Invalid question_type: essay');
      expect(mockProvider.analyse).not.toHaveBeenCalled();
    });

    it('throws for an invalid difficulty', async () => {
      await expect(
        analyseAnswer({ ...validSubmission, difficulty: 'extreme' })
      ).rejects.toThrow('Invalid difficulty: extreme');
      expect(mockProvider.analyse).not.toHaveBeenCalled();
    });

    it.each([
      ['missing options', undefined],
      ['non-array options', 'A, B, C, D'],
      ['too few options (3)', ['A', 'B', 'C']],
      ['too many options (5)', ['A', 'B', 'C', 'D', 'E']],
    ])('throws for mcq submission with %s', async (_label, options) => {
      await expect(
        analyseAnswer({
          ...validSubmission,
          question_type: 'mcq',
          options,
        })
      ).rejects.toThrow('MCQ submissions must include exactly 4 options');
      expect(mockProvider.analyse).not.toHaveBeenCalled();
    });
  });

  describe('blank student_answer short-circuit', () => {
    it.each(['', '   ', '\t\n  '])(
      'returns the blank-answer fallback without calling the AI provider for "%s"',
      async (blankAnswer) => {
        const result = await analyseAnswer({
          ...validSubmission,
          student_answer: blankAnswer,
        });

        expect(mockProvider.analyse).not.toHaveBeenCalled();
        expect(result).toEqual({
          submission_id: 'sub-123',
          is_correct: false,
          root_gap: 'No answer submitted',
          explanation:
            'It looks like you did not submit an answer. Give it a try — there are no wrong attempts!',
          next_step:
            'Try writing down what you know about this topic, even if you are unsure.',
          teacher_report:
            'Student submitted a blank answer. No diagnostic possible. Follow up to check if there was a technical issue or if the student chose not to attempt the question.',
          confidence_score: 1.00,
        });
        expect(result).not.toHaveProperty('ai_failed');
      }
    );
  });

  describe('successful mocked provider response', () => {
    it('returns the parsed diagnostic result with submission_id passed through', async () => {
      mockProvider.analyse.mockResolvedValueOnce(mockParsedResult);

      const result = await analyseAnswer(validSubmission);

      expect(mockProvider.analyse).toHaveBeenCalledTimes(1);
      expect(mockProvider.analyse).toHaveBeenCalledWith(validSubmission);
      expect(result).toEqual({
        submission_id: 'sub-123',
        is_correct: false,
        root_gap: 'Inverse operations',
        explanation: 'You added 3 instead of subtracting 3 from both sides.',
        next_step: null,
        teacher_report: 'Student misapplied inverse operations on the constant term.',
        confidence_score: 0.95,
      });
      expect(result).not.toHaveProperty('ai_failed');
    });

    it('sets submission_id to null (not undefined) when omitted', async () => {
      mockProvider.analyse.mockResolvedValueOnce(mockParsedResult);

      const { submission_id: _omitted, ...withoutId } = validSubmission;
      const result = await analyseAnswer(withoutId);

      expect(result.submission_id).toBeNull();
      expect(result.submission_id).not.toBeUndefined();
    });
  });

  describe('error fallback handling', () => {
    it('returns the safe fallback with ai_failed: true when provider.analyse throws, without rejecting', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockProvider.analyse.mockRejectedValueOnce(new Error('AI service error (status 503)'));

      const result = await analyseAnswer(validSubmission);

      expect(result).toEqual({
        submission_id: 'sub-123',
        is_correct: false,
        root_gap: 'Unable to diagnose — AI engine error',
        explanation:
          'We could not analyse your answer right now. Your teacher has been notified.',
        next_step: null,
        teacher_report:
          'AI engine failed to analyse this submission. Please try again or contact support.',
        confidence_score: 0.00,
        ai_failed: true,
      });
      expect(result.root_gap.startsWith(FALLBACK_ROOT_GAP_PREFIX)).toBe(true);
      expect(errorSpy).toHaveBeenCalledWith(
        '[AI Engine] Error analysing submission:',
        'AI service error (status 503)'
      );

      errorSpy.mockRestore();
    });

    it('returns the safe fallback with ai_failed: true when provider throws a parse error', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockProvider.analyse.mockRejectedValueOnce(
        new Error('Gemini response was not valid JSON: not json')
      );

      const result = await analyseAnswer(validSubmission);

      expect(result.is_correct).toBe(false);
      expect(result.root_gap).toBe('Unable to diagnose — AI engine error');
      expect(result.root_gap.startsWith(FALLBACK_ROOT_GAP_PREFIX)).toBe(true);
      expect(result.confidence_score).toBe(0.00);
      expect(result.ai_failed).toBe(true);

      errorSpy.mockRestore();
    });
  });
});
