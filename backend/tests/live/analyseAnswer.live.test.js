import 'dotenv/config';
import { describe, it, expect } from 'vitest';
import { analyseAnswer } from '../../ai/analyseAnswer.js';

describe('analyseAnswer (live Gemini API smoke test)', () => {
  it('calls the real Gemini API and returns a valid diagnostic result', async () => {
    expect(
      process.env.GEMINI_API_KEY,
      'GEMINI_API_KEY must be set in the environment (or backend/.env) to run live tests'
    ).toBeTruthy();

    const result = await analyseAnswer({
      submission_id: 'live-smoke-test',
      subject: 'Mathematics',
      topic: 'Linear Equations',
      difficulty: 'easy',
      question: 'Solve for x: 2x + 3 = 11',
      correct_answer: 'x = 4',
      student_answer: 'x = 4',
      question_type: 'short',
    });

    expect(result.submission_id).toBe('live-smoke-test');
    expect(typeof result.is_correct).toBe('boolean');
    expect(result.root_gap).not.toBe('Unable to diagnose — AI engine error');
    expect(typeof result.explanation).toBe('string');
    expect(result.explanation.length).toBeGreaterThan(0);
    expect(typeof result.teacher_report).toBe('string');
    expect(result.teacher_report.length).toBeGreaterThan(0);
    expect(typeof result.confidence_score).toBe('number');
    expect(result.confidence_score).toBeGreaterThanOrEqual(0);
    expect(result.confidence_score).toBeLessThanOrEqual(1);
  });

  it('diagnoses a wrong MCQ with is_correct: false and a sensible root_gap', async () => {
    expect(
      process.env.GEMINI_API_KEY,
      'GEMINI_API_KEY must be set in the environment (or backend/.env) to run live tests'
    ).toBeTruthy();

    const result = await analyseAnswer({
      submission_id: 'live-mcq-wrong-test',
      subject: 'Mathematics',
      topic: 'Linear Equations',
      difficulty: 'easy',
      question: 'Solve for x: 2x + 3 = 11',
      correct_answer: 'x = 4',
      student_answer: 'x = 7',
      question_type: 'mcq',
      options: ['x = 2', 'x = 4', 'x = 7', 'x = 8'],
    });

    expect(result.submission_id).toBe('live-mcq-wrong-test');
    expect(result.is_correct).toBe(false);
    expect(typeof result.root_gap).toBe('string');
    expect(result.root_gap.trim().length).toBeGreaterThan(0);
    expect(result.root_gap).not.toMatch(/^Unable to diagnose/);
    expect(typeof result.explanation).toBe('string');
    expect(result.explanation.length).toBeGreaterThan(0);
    expect(typeof result.teacher_report).toBe('string');
    expect(result.teacher_report.length).toBeGreaterThan(0);
    expect(typeof result.confidence_score).toBe('number');
    expect(result.confidence_score).toBeGreaterThan(0);
    expect(result.confidence_score).toBeLessThanOrEqual(1);
  });
});
