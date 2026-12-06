import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockFrom, mockAnalyseAnswer, mockUpdateStudentProfile } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
  mockAnalyseAnswer: vi.fn(),
  mockUpdateStudentProfile: vi.fn(),
}));

vi.mock('../lib/supabaseAdmin.js', () => ({
  default: { from: mockFrom },
}));

vi.mock('../ai/analyseAnswer.js', () => ({
  analyseAnswer: mockAnalyseAnswer,
}));

vi.mock('../services/studentProfileService.js', () => ({
  updateStudentProfile: mockUpdateStudentProfile,
}));

import {
  mapWithConcurrency,
  processQuizSubmission,
  getSubmissionStatus,
} from '../services/submissionService.js';

describe('mapWithConcurrency', () => {
  it('bounds concurrent executions and preserves original order', async () => {
    let inFlight = 0;
    let peakInFlight = 0;

    const items = [10, 20, 30, 40, 50, 60];
    const results = await mapWithConcurrency(items, 2, async (item, idx) => {
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      await new Promise((r) => setTimeout(r, (items.length - idx) * 5));
      inFlight -= 1;
      return item * 2;
    });

    expect(peakInFlight).toBeLessThanOrEqual(2);
    expect(results).toEqual([20, 40, 60, 80, 100, 120]);
  });

  it('returns empty array for empty input', async () => {
    expect(await mapWithConcurrency([], 5, async () => 1)).toEqual([]);
  });
});

describe('processQuizSubmission', () => {
  const STUDENT_ID = '11111111-1111-4111-8111-111111111111';
  const CLASS_ID = '22222222-2222-4222-8222-222222222222';
  const OTHER_CLASS_ID = '33333333-3333-4333-8333-333333333333';
  const Q1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const Q2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const Q3 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const Q4 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('batches reads, skips unenrolled/duplicate answers, retries incomplete ones, and excludes teacher_report', async () => {
    const insertedSubmissions = [];
    const insertedAnalyses = [];
    let nextSubNum = 100;

    mockFrom.mockImplementation((table) => {
      if (table === 'questions') {
        return {
          select: () => ({
            in: async () => ({
              data: [
                {
                  id: Q1,
                  class_id: CLASS_ID,
                  topic: 'Fractions',
                  type: 'short',
                  difficulty: 'easy',
                  content: '1/2 + 1/4',
                  correct_answer: '3/4',
                  options: null,
                },
                {
                  id: Q2,
                  class_id: CLASS_ID,
                  topic: 'Fractions',
                  type: 'short',
                  difficulty: 'medium',
                  content: '2/3 + 1/3',
                  correct_answer: '1',
                  options: null,
                },
                {
                  id: Q3,
                  class_id: CLASS_ID,
                  topic: 'Algebra',
                  type: 'short',
                  difficulty: 'easy',
                  content: '2x = 6',
                  correct_answer: '3',
                  options: null,
                },
                {
                  id: Q4,
                  class_id: OTHER_CLASS_ID, // not enrolled
                  topic: 'Geometry',
                  type: 'short',
                  difficulty: 'easy',
                  content: 'Sides of a triangle',
                  correct_answer: '3',
                  options: null,
                },
              ],
              error: null,
            }),
          }),
        };
      }

      if (table === 'class_enrollments') {
        return {
          select: () => ({
            eq: () => ({
              in: async () => ({
                data: [{ class_id: CLASS_ID }],
                error: null,
              }),
            }),
          }),
        };
      }

      if (table === 'classes') {
        return {
          select: () => ({
            in: async () => ({
              data: [{ id: CLASS_ID, subject: 'Mathematics' }],
              error: null,
            }),
          }),
        };
      }

      if (table === 'submissions') {
        return {
          select: () => ({
            eq: () => ({
              in: async () => ({
                // Q2 already analysed (duplicate -> skip), Q3 incomplete (no analysis -> retry)
                data: [
                  { id: 'sub-existing-q2', question_id: Q2, answer_content: '1' },
                  { id: 'sub-incomplete-q3', question_id: Q3, answer_content: 'x = 3' },
                ],
                error: null,
              }),
            }),
          }),
          insert: (rows) => {
            insertedSubmissions.push(...rows);
            nextSubNum += 1;
            const createdId = `sub-new-${nextSubNum}`;
            return {
              select: () => ({
                single: async () => ({ data: { id: createdId }, error: null }),
              }),
            };
          },
        };
      }

      if (table === 'ai_analyses') {
        return {
          select: () => ({
            in: async () => ({
              data: [{ submission_id: 'sub-existing-q2' }],
              error: null,
            }),
          }),
          insert: async (rows) => {
            insertedAnalyses.push(...rows);
            return { error: null };
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    });

    mockAnalyseAnswer.mockImplementation(async (payload) => ({
      submission_id: payload.submission_id,
      is_correct: payload.question === '2x = 6',
      root_gap: payload.question === '2x = 6' ? null : 'Common denominators',
      explanation: 'Student-safe explanation.',
      teacher_report: 'SECRET TEACHER NOTE',
      confidence_score: 0.91,
    }));

    mockUpdateStudentProfile.mockResolvedValue(undefined);

    const results = await processQuizSubmission(STUDENT_ID, [
      { question_id: Q1, answer_content: '2/6' },
      { question_id: Q1, answer_content: 'duplicate in same request' },
      { question_id: Q2, answer_content: '1' },
      { question_id: Q3, answer_content: 'ignored retry text' },
      { question_id: Q4, answer_content: '3' },
    ]);

    // Only Q1 (new) and Q3 (retried incomplete) should be scored
    expect(results).toHaveLength(2);
    expect(results.map((r) => r.question_id)).toEqual([Q1, Q3]);

    // Strictly excludes teacher_report from student response
    for (const r of results) {
      expect(r).not.toHaveProperty('teacher_report');
    }

    // Q3 retried using its saved answer_content, not a new submission insert
    expect(insertedSubmissions).toHaveLength(1);
    expect(insertedSubmissions[0].question_id).toBe(Q1);
    expect(results[1].student_answer).toBe('x = 3');

    // Both Q1 and Q3 persisted to ai_analyses & updated student_profiles
    expect(insertedAnalyses).toHaveLength(2);
    expect(mockUpdateStudentProfile).toHaveBeenCalledTimes(2);
  });

  it('does not persist unusable AI fallback analyses so failed submissions remain retryable', async () => {
    const insertedAnalyses = [];

    mockFrom.mockImplementation((table) => {
      if (table === 'questions') {
        return {
          select: () => ({
            in: async () => ({
              data: [
                {
                  id: Q1,
                  class_id: CLASS_ID,
                  topic: 'Fractions',
                  type: 'short',
                  difficulty: 'easy',
                  content: '1/2 + 1/4',
                  correct_answer: '3/4',
                  options: null,
                },
              ],
              error: null,
            }),
          }),
        };
      }
      if (table === 'class_enrollments') {
        return {
          select: () => ({
            eq: () => ({
              in: async () => ({ data: [{ class_id: CLASS_ID }], error: null }),
            }),
          }),
        };
      }
      if (table === 'classes') {
        return {
          select: () => ({
            in: async () => ({ data: [{ id: CLASS_ID, subject: 'Mathematics' }], error: null }),
          }),
        };
      }
      if (table === 'submissions') {
        return {
          select: () => ({
            eq: () => ({
              in: async () => ({ data: [], error: null }),
            }),
          }),
          insert: () => ({
            select: () => ({
              single: async () => ({ data: { id: 'sub-fail-1' }, error: null }),
            }),
          }),
        };
      }
      if (table === 'ai_analyses') {
        return {
          insert: async (rows) => {
            insertedAnalyses.push(...rows);
            return { error: null };
          },
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    mockAnalyseAnswer.mockResolvedValueOnce({
      submission_id: 'sub-fail-1',
      is_correct: false,
      root_gap: 'Unable to diagnose — AI engine error',
      explanation: 'We could not analyse your answer right now.',
      teacher_report: 'AI engine failed.',
      confidence_score: 0.0,
    });

    const results = await processQuizSubmission(STUDENT_ID, [
      { question_id: Q1, answer_content: '3/4' },
    ]);

    expect(results).toEqual([]);
    expect(insertedAnalyses).toHaveLength(0);
    expect(mockUpdateStudentProfile).not.toHaveBeenCalled();
  });

  it('getSubmissionStatus only counts usable analyses toward completion', async () => {
    mockFrom.mockImplementation((table) => {
      if (table === 'class_enrollments') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { id: 'enr-1' }, error: null }),
              }),
            }),
          }),
        };
      }
      if (table === 'questions') {
        return {
          select: () => ({
            eq: async () => ({ data: [{ id: Q1 }, { id: Q2 }], error: null }),
          }),
        };
      }
      if (table === 'submissions') {
        return {
          select: () => ({
            eq: () => ({
              in: async () => ({ data: [{ id: 's1' }, { id: 's2' }], error: null }),
            }),
          }),
        };
      }
      if (table === 'ai_analyses') {
        return {
          select: () => ({
            in: async () => ({
              data: [
                { submission_id: 's1', root_gap: null, confidence_score: 0.95 },
                {
                  submission_id: 's2',
                  root_gap: 'Unable to diagnose — AI engine error',
                  confidence_score: 0.0,
                },
              ],
              error: null,
            }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    const status = await getSubmissionStatus(CLASS_ID, STUDENT_ID);
    expect(status).toEqual({ completed: false, answered: 1, total: 2 });
  });
});
