import { describe, it, expect, vi } from 'vitest';

const captured = [];
const spyProvider = {
  name: 'spy',
  generateJson: vi.fn(async (systemPrompt, userMessage) => {
    captured.push({ systemPrompt, userMessage });
    if (userMessage.includes('<grading_request>')) return '{"verdict":"incorrect"}';
    if (userMessage.includes('<solve_request>')) return '[{"draft_id":"d1","answer":"3/4"}]';
    return JSON.stringify({
      headline: 'Focus on fractions',
      improvement: '1 gap closed.',
      gaps: [],
      teaching_actions: [],
      students_to_check_in_with: [],
      warmup_question: 'What is 1/2 + 1/2?',
    });
  }),
};

vi.mock('../ai/providers/index.js', () => ({
  getProvider: () => spyProvider,
}));

const { buildGenerationPrompt } = await import('../ai/questionGeneration/buildGenerationPrompt.js');
const { buildSolverPrompt, verifyDrafts } = await import('../ai/questionGeneration/verifyDrafts.js');
const { generateReportNarrative } = await import('../ai/reportAnalysis.js');
const { gradeItemAnswer } = await import('../services/itemPoolService.js');

const FORBIDDEN_PII = [
  'Ama Mensah',
  'ama.mensah@audit.gapmap.test',
  'student-uuid-9999',
  'TEACHER_SECRET_EXPLANATION',
  'SECRET_CORRECT_KEY',
];

function assertNoLeak(text, label) {
  for (const token of FORBIDDEN_PII) {
    expect(text, `${label} leaked forbidden token "${token}"`).not.toContain(token);
  }
}

describe('consolidated spy-provider privacy check across all 5 AI prompt paths', () => {
  it('contains zero student names, emails, ids, or forbidden keys in report, generation, solver, grading, and verification prompts', async () => {
    captured.length = 0;

    // 1. Generation prompt
    const gen = buildGenerationPrompt({
      subject: 'Mathematics',
      concept: { name: 'Adding fractions', description: 'Add unlike denominators', grade_band: 'JHS 1' },
      difficulty: 'easy',
      count: 2,
      types: ['mcq', 'short'],
      notes: 'Use Ghanaian cedis examples.',
      avoid: [],
    });
    assertNoLeak(gen.systemPrompt + gen.userMessage, 'generation');

    // 2. Solver prompt
    const solver = buildSolverPrompt([
      {
        draft_id: 'd1',
        type: 'mcq',
        content: 'What is 1/2 + 1/4?',
        options: ['1/4', '2/6', '3/4', '1'],
        correct_answer: 'SECRET_CORRECT_KEY',
        explanation: 'TEACHER_SECRET_EXPLANATION',
        distractor_notes: ['SECRET_NOTE'],
      },
    ]);
    assertNoLeak(solver.systemPrompt + solver.userMessage, 'solver');

    // 3. Verification path (verifyDrafts calls spyProvider)
    await verifyDrafts(spyProvider, [
      {
        draft_id: 'd1',
        type: 'mcq',
        content: 'What is 1/2 + 1/4?',
        options: ['1/4', '2/6', '3/4', '1'],
        correct_answer: 'SECRET_CORRECT_KEY',
        explanation: 'TEACHER_SECRET_EXPLANATION',
      },
    ]);

    // 4. Short-answer grading path (only the single answer being graded)
    await gradeItemAnswer(
      {
        type: 'short',
        content: 'Convert 1/2 to decimal',
        correct_answer: '0.5',
        accepted_answers: ['0.5'],
      },
      'SINGLE_STUDENT_ANSWER_ONLY',
      { provider: spyProvider }
    );

    // 5. Class insights report path
    await generateReportNarrative({
      provider: spyProvider,
      classSubject: 'Mathematics',
      groupBy: 'topic',
      rankedGaps: [{ rank: 1, topic: 'Fractions', accuracy: 0.35, students_struggling: 3, students_attempted: 5 }],
      checkInCandidates: [{ label: 'Student 1', avg_accuracy: 0.3 }],
      improvement: { closed: 1, worsened: 0, biggest_improvement: 'Fractions' },
    });

    expect(captured.length).toBe(3);
    for (const [i, call] of captured.entries()) {
      assertNoLeak(call.systemPrompt + call.userMessage, `captured[${i}]`);
    }

    const gradeCall = captured.find((c) => c.userMessage.includes('<grading_request>'));
    expect(gradeCall.userMessage).toContain('SINGLE_STUDENT_ANSWER_ONLY');
    expect(gradeCall.userMessage).toContain('<student_answer>');
  });
});
