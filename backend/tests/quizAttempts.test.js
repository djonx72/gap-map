import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeDb } from './helpers/fakeDb.js';

describe('quiz attempts', () => {
  let db, service, quizService, workerFactory, updateProfile, fixture;

  beforeEach(async () => {
    vi.resetModules();
    db = createFakeDb();
    updateProfile = vi.fn().mockResolvedValue(undefined);
    vi.doMock('../lib/supabaseAdmin.js', () => ({ default: db.client }));
    vi.doMock('../services/studentProfileService.js', () => ({ updateStudentProfile: updateProfile }));
    service = await import('../services/submissionService.js');
    quizService = await import('../services/quizService.js');
    ({ createAnalysisWorker: workerFactory } = await import('../workers/analysisWorker.js'));
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id, subject: 'Mathematics' });
    db.enrollStudent(cls.id, student.id);
    const questions = [1, 2].map(n => db.makeQuestion({
      class_id: cls.id, teacher_id: teacher.id, type: 'short', topic: 'Algebra',
      content: 'Question ' + n, correct_answer: '4', explanation: 'Subtract first.',
    }));
    const quiz = db.makeQuiz({
      class_id: cls.id, status: 'published', max_attempts: 2, show_correct_after: 'submitted',
      question_ids: questions.map(q => q.id),
    });
    fixture = { student, teacher, quiz, questions, cls };
  });

  function answers(text) {
    return fixture.questions.map(q => ({ question_id: q.id, answer_content: text }));
  }

  it('preserves earlier attempts, enforces sequence and processes retake jobs', async () => {
    const { student, quiz } = fixture;
    const first = await service.processQuizSubmission(student.id, quiz.id, answers('first'), 1);
    expect(first.pending).toBe(2);
    const original = structuredClone(db.getTable('submissions'));
    const worker = workerFactory({
      db: db.client, updateStudentProfile: updateProfile,
      analyseAnswer: vi.fn().mockResolvedValue({
        is_correct: true, root_gap: null, explanation: 'Correct', teacher_report: 'Report',
        confidence_score: 0.9,
      }),
    });
    expect((await worker.pollOnce()).done).toBe(2);
    expect(updateProfile).toHaveBeenCalledTimes(2);
    const originalAnalyses = structuredClone(db.getTable('ai_analyses'));
    expect((await quizService.getQuizForTaking(quiz.id, student.id)).attempt_number).toBe(2);
    expect((await quizService.listQuizzesForStudent(fixture.cls.id, student.id))[0])
      .toMatchObject({ attempts_used: 1, max_attempts: 2, can_retake: true });
    await expect(service.processQuizSubmission(student.id, quiz.id, answers('skip'), 3))
      .rejects.toMatchObject({ statusCode: 409 });
    await service.processQuizSubmission(student.id, quiz.id, answers('second'), 2);
    expect((await worker.pollOnce()).done).toBe(2);
    expect(updateProfile).toHaveBeenCalledTimes(4);
    expect(db.getTable('submissions').slice(0, 2)).toEqual(original);
    expect(db.getTable('ai_analyses').slice(0, 2)).toEqual(originalAnalyses);
    const old = await service.getStudentQuizResults(quiz.id, student.id, 1, true);
    expect(old.results.map(r => r.student_answer)).toEqual(['first', 'first']);
    expect(old.attempt_number).toBe(1);
    expect(old.attempts_used).toBe(2);
    await expect(quizService.getQuizForTaking(quiz.id, student.id))
      .rejects.toMatchObject({ statusCode: 409, publicMessage: 'No attempts left.' });
    await service.processQuizSubmission(student.id, quiz.id, answers('second'), 2);
    expect(db.getTable('submissions')).toHaveLength(4);
    await expect(service.processQuizSubmission(student.id, quiz.id, answers('third'), 3))
      .rejects.toMatchObject({ statusCode: 409 });
    await expect(service.processQuizSubmission(student.id, quiz.id, answers('first'), 1))
      .rejects.toMatchObject({ statusCode: 409 });
    const history = await service.getStudentQuizAttempts(quiz.id, student.id);
    expect(history.map(x => [x.attempt_number, x.total, x.correct, x.score]))
      .toEqual([[1, 2, 2, 100], [2, 2, 2, 100]]);
    expect(await service.getSubmissionStatus(quiz.id, student.id, 1))
      .toMatchObject({ attempt_number: 1, attempts_used: 2, max_attempts: 2, can_retake: false, done: 2 });
    expect((await service.getStudentQuizResults(quiz.id, student.id, undefined, true)).attempt_number).toBe(2);
    const { loadClassDataset } = await import('../services/insightsService.js');
    const firstInsights = await loadClassDataset(fixture.cls.id, { quizId: quiz.id, attemptMode: 'first' });
    const latestInsights = await loadClassDataset(fixture.cls.id, { quizId: quiz.id });
    expect(firstInsights.answers.map(row => row.answer_content)).toEqual(['first', 'first']);
    expect(latestInsights.answers.map(row => row.answer_content)).toEqual(['second', 'second']);
  });

  it('continues an incomplete attempt and prevents starting the next', async () => {
    const { student, quiz } = fixture;
    await service.processQuizSubmission(student.id, quiz.id, answers('partial').slice(0, 1), 1);
    expect((await quizService.getQuizForTaking(quiz.id, student.id)).attempt_number).toBe(1);
    await expect(service.processQuizSubmission(student.id, quiz.id, answers('next'), 2))
      .rejects.toMatchObject({ statusCode: 409 });
    const history = await service.getStudentQuizAttempts(quiz.id, student.id);
    expect(history[0]).toMatchObject({ total: 1, pending: 1, score: null });
    await service.processQuizSubmission(student.id, quiz.id, answers('finish'), 1);
    expect(db.getTable('submissions').map(row => row.answer_content)).toEqual(['partial', 'finish']);
  });

  it('releases answers according to the configured setting', async () => {
    const { student, quiz } = fixture;
    await service.processQuizSubmission(student.id, quiz.id, answers('first'), 1);
    const result = () => service.getStudentQuizResults(quiz.id, student.id, 1, true);
    expect((await result()).results[0]).not.toHaveProperty('correct_answer');
    await db.client.from('quizzes').update({ show_correct_after: 'never', status: 'closed' }).eq('id', quiz.id);
    expect((await result()).results[0]).not.toHaveProperty('correct_answer');
    await db.client.from('quizzes').update({ show_correct_after: 'closed' }).eq('id', quiz.id);
    expect((await result()).results[0]).toMatchObject({ correct_answer: '4', question_explanation: 'Subtract first.' });
    await db.client.from('quizzes').update({ status: 'published', show_correct_after: 'submitted' }).eq('id', quiz.id);
    await service.processQuizSubmission(student.id, quiz.id, answers('second'), 2);
    expect((await result()).results[0]).toMatchObject({ correct_answer: '4' });
  });

  it('releases submitted answers immediately when only one attempt is allowed', async () => {
    const { student, quiz } = fixture;
    await db.client.from('quizzes').update({ max_attempts: 1 }).eq('id', quiz.id);
    await service.processQuizSubmission(student.id, quiz.id, answers('first'), 1);
    const { results } = await service.getStudentQuizResults(quiz.id, student.id, 1, true);
    expect(results[0]).toMatchObject({ correct_answer: '4', question_explanation: 'Subtract first.' });
  });

  it('rejects submissions while closed or draft', async () => {
    const { student, quiz } = fixture;
    for (const [status, statusCode] of [['closed', 403], ['draft', 404]]) {
      await db.client.from('quizzes').update({ status }).eq('id', quiz.id);
      await expect(service.processQuizSubmission(student.id, quiz.id, answers('x'), 1))
        .rejects.toMatchObject({ statusCode });
    }
  });

  it('creates and updates settings in every quiz status', async () => {
    const { teacher, quiz, cls } = fixture;
    const created = await quizService.createQuiz(teacher.id, cls.id, 'New', null, {
      max_attempts: 4, show_correct_after: 'never',
    });
    expect(created).toMatchObject({ max_attempts: 4, show_correct_after: 'never' });
    for (const status of ['draft', 'published', 'closed']) {
      await db.client.from('quizzes').update({ status }).eq('id', quiz.id);
      const updated = await quizService.updateQuiz(quiz.id, teacher.id, {
        max_attempts: 3, show_correct_after: 'closed',
      });
      expect(updated).toMatchObject({ status, max_attempts: 3, show_correct_after: 'closed' });
    }
  });
});
