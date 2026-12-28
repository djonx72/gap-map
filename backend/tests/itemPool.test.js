import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createFakeDb } from './helpers/fakeDb.js';

let fakeDb;
let mockProvider;

vi.mock('../lib/supabaseAdmin.js', () => ({
  get default() {
    return fakeDb.client;
  },
}));

vi.mock('../ai/providers/index.js', () => ({
  getProvider: () => mockProvider,
}));

const {
  ensureItems,
  gradeItemAnswer,
  toStudentItem,
  revealItem,
  getHint,
  reportItem,
  recordServed,
  recordResult,
  _clearLocksForTests,
} = await import('../services/itemPoolService.js');

describe('itemPoolService', () => {
  beforeEach(() => {
    fakeDb = createFakeDb();
    _clearLocksForTests();
    mockProvider = {
      name: 'mock-gemini',
      generateQuestions: vi.fn(),
      generateJson: vi.fn(),
    };
  });

  it('serves only active verified items and never inserts unverified/mismatch items', async () => {
    const concept = fakeDb.makeConcept({ name: 'Fractions', subject: 'Mathematics' });

    // Pre-seed one unverified and one flagged item — neither should be served
    await fakeDb.client.from('concept_items').insert([
      {
        concept_id: concept.id,
        type: 'short',
        difficulty: 'easy',
        content: 'Unverified item',
        correct_answer: '1',
        accepted_answers: ['1'],
        status: 'active',
        verified: false,
      },
      {
        concept_id: concept.id,
        type: 'short',
        difficulty: 'easy',
        content: 'Flagged item',
        correct_answer: '2',
        accepted_answers: ['2'],
        status: 'flagged',
        verified: true,
      },
    ]);

    mockProvider.generateQuestions.mockResolvedValueOnce([
      {
        type: 'short',
        difficulty: 'easy',
        content: 'Write 0.5 as a fraction',
        correct_answer: '1/2',
        accepted_answers: ['1/2', '0.5'],
        explanation: 'Half is 1/2.',
        hint: 'Think of 5 out of 10.',
      },
      {
        type: 'short',
        difficulty: 'easy',
        content: 'Mismatch item',
        correct_answer: '99',
        accepted_answers: ['99'],
        explanation: 'Bad key.',
        hint: 'N/A',
      },
    ]);

    mockProvider.generateJson.mockImplementationOnce(async (_sys, userMsg) => {
      const ids = [...userMsg.matchAll(/<draft_id>([^<]+)<\/draft_id>/g)].map((m) => m[1]);
      return JSON.stringify([
        { draft_id: ids[0], answer: '\\frac{1}{2}' }, // matches
        { draft_id: ids[1], answer: '1' },            // mismatch
      ]);
    });

    const items = await ensureItems(concept.id, { difficulty: 'easy', count: 1 });
    expect(items).toHaveLength(1);
    expect(items[0].content).toBe('Write 0.5 as a fraction');
    expect(items[0].verified).toBe(true);

    // Ensure mismatch item was never inserted
    const allRows = fakeDb.getTable('concept_items');
    expect(allRows.some((r) => r.content === 'Mismatch item')).toBe(false);

    // Student-safe shape never leaks key, accepted_answers, explanation, or hint
    const safe = toStudentItem(items[0]);
    expect(safe).toEqual({
      id: items[0].id,
      type: 'short',
      difficulty: 'easy',
      content: 'Write 0.5 as a fraction',
      options: null,
    });
    expect(revealItem(items[0])).toEqual({
      correct_answer: '1/2',
      accepted_answers: ['1/2', '0.5'],
      explanation: 'Half is 1/2.',
    });
    expect(getHint(items[0])).toEqual({ hint: 'Think of 5 out of 10.' });
  });

  it('uses a per-concept in-process lock to prevent duplicate concurrent generation', async () => {
    const concept = fakeDb.makeConcept({ name: 'Decimals', subject: 'Mathematics' });
    let resolveGen;
    mockProvider.generateQuestions.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveGen = resolve;
        })
    );
    mockProvider.generateJson.mockImplementationOnce(async (_sys, userMsg) => {
      const ids = [...userMsg.matchAll(/<draft_id>([^<]+)<\/draft_id>/g)].map((m) => m[1]);
      return JSON.stringify([{ draft_id: ids[0], answer: '1/2' }]);
    });

    const p1 = ensureItems(concept.id, { difficulty: 'easy', count: 1 });
    const p2 = ensureItems(concept.id, { difficulty: 'easy', count: 1 });

    await new Promise((r) => setTimeout(r, 10));
    resolveGen([
      {
        type: 'short',
        difficulty: 'easy',
        content: '0.5 as fraction',
        correct_answer: '1/2',
        accepted_answers: ['1/2', '0.5'],
        explanation: 'Half.',
      },
    ]);

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(mockProvider.generateQuestions).toHaveBeenCalledTimes(1);
    expect(r1).toHaveLength(1);
    expect(r2).toHaveLength(1);
  });

  it('grades mcq deterministically, short via equivalence then AI, and returns ungraded on AI failure', async () => {
    const mcq = { type: 'mcq', correct_answer: '3/4' };
    expect(await gradeItemAnswer(mcq, '3/4')).toEqual({ verdict: 'correct', via: 'deterministic' });
    expect(await gradeItemAnswer(mcq, '1/2')).toEqual({ verdict: 'incorrect', via: 'deterministic' });

    const shortItem = { type: 'short', content: 'Half?', correct_answer: '1/2', accepted_answers: ['1/2'] };
    expect(await gradeItemAnswer(shortItem, '0.5')).toEqual({ verdict: 'correct', via: 'deterministic' });
    expect(await gradeItemAnswer(shortItem, '\\frac{1}{2}')).toEqual({ verdict: 'correct', via: 'deterministic' });

    // AI fallback returns correct
    mockProvider.generateJson.mockResolvedValueOnce('{"verdict":"correct"}');
    const aiOk = await gradeItemAnswer(shortItem, 'one half', { provider: mockProvider });
    expect(aiOk).toEqual({ verdict: 'correct', via: 'ai' });
    // Ensure grading prompt wraps student answer and contains no student_id
    const gradingPrompt = mockProvider.generateJson.mock.calls[0][1];
    expect(gradingPrompt).toContain('<student_answer>');
    expect(gradingPrompt).not.toContain('student_id');

    // AI failure -> ungraded
    mockProvider.generateJson.mockRejectedValueOnce(new Error('503 UNAVAILABLE'));
    const aiFail = await gradeItemAnswer(shortItem, 'two quarters', { provider: mockProvider });
    expect(aiFail).toEqual({ verdict: 'ungraded', via: 'ai' });
  });

  it('flags an item after 2 distinct student reports and tracks served/correct counts', async () => {
    const concept = fakeDb.makeConcept({ name: 'Ratio', subject: 'Mathematics' });
    const s1 = fakeDb.makeStudent();
    const s2 = fakeDb.makeStudent();

    const { data: inserted } = await fakeDb.client
      .from('concept_items')
      .insert([{
        concept_id: concept.id,
        type: 'short',
        difficulty: 'easy',
        content: '1:2 as fraction',
        correct_answer: '1/2',
        accepted_answers: ['1/2', '0.5'],
        status: 'active',
        verified: true,
      }])
      .select('*')
      .single();

    await recordServed(inserted.id);
    await recordResult(inserted.id, true);
    const afterStats = fakeDb.getTable('concept_items')[0];
    expect(afterStats.times_served).toBe(1);
    expect(afterStats.times_correct).toBe(1);

    const r1 = await reportItem(inserted.id, s1.id, 'Unclear');
    expect(r1.flagged).toBe(false);
    // Same student reporting again does not flag
    const r1dup = await reportItem(inserted.id, s1.id, 'Still unclear');
    expect(r1dup.flagged).toBe(false);
    // Second distinct student triggers flag
    const r2 = await reportItem(inserted.id, s2.id, 'Wrong key');
    expect(r2.flagged).toBe(true);
    expect(fakeDb.getTable('concept_items')[0].status).toBe('flagged');
  });
});
