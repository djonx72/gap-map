import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { buildTestApp } from './helpers/buildTestApp.js';

describe('Async quiz submission, analysis worker, and keyed profile lock', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function seedQuiz(db, questionCount = 4, type = 'short') {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id, subject: 'Mathematics' });
    db.enrollStudent(cls.id, student.id);

    const questions = Array.from({ length: questionCount }, (_, idx) =>
      db.makeQuestion({
        class_id: cls.id,
        teacher_id: teacher.id,
        type,
        topic: idx % 2 === 0 ? 'Fractions' : 'Algebra',
        content: `Question ${idx + 1}`,
        correct_answer: type === 'mcq' ? '4' : 'answer',
        options: type === 'mcq' ? ['2', '4', '6', '8'] : null,
      })
    );

    const quiz = db.makeQuiz({
      class_id: cls.id,
      status: 'published',
      question_ids: questions.map((q) => q.id),
    });

    return { school, teacher, student, cls, questions, quiz };
  }

  it('returns 202 immediately even when mocked AI takes 5s, then worker processes every job', async () => {
    const { app, db, tokenFor, aiMock } = await buildTestApp();
    const { createAnalysisWorker } = await import('../workers/analysisWorker.js');
    const { student, questions, quiz } = seedQuiz(db, 3, 'short');

    // Mock AI to take 5 seconds per call
    aiMock.setResponse(
      () =>
        new Promise((resolve) =>
          setTimeout(
            () =>
              resolve(
                JSON.stringify({
                  is_correct: true,
                  root_gap: null,
                  explanation: 'Correct!',
                  next_step: null,
                  teacher_report: 'SECRET REPORT',
                  confidence_score: 0.95,
                })
              ),
            5000
          )
        )
    );

    const start = Date.now();
    const submitRes = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({
        quiz_id: quiz.id,
        answers: questions.map((q) => ({ question_id: q.id, answer_content: 'my answer' })),
      });
    const elapsedMs = Date.now() - start;

    expect(submitRes.status).toBe(202);
    expect(submitRes.body).toEqual({ quiz_id: quiz.id, total: 3, pending: 3 });
    expect(elapsedMs).toBeLessThan(1000);
    expect(aiMock.callCount).toBe(0);

    // Switch to fast AI and run worker
    aiMock.reset();
    const worker = createAnalysisWorker({ db: db.client, concurrency: 5 });
    const pollResult = await worker.pollOnce();

    expect(pollResult).toEqual({ claimed: 3, done: 3, retried: 0, failed: 0 });
    expect(aiMock.callCount).toBe(3);
    expect(db.getTable('ai_analyses')).toHaveLength(3);
    expect(db.getTable('analysis_jobs').every((j) => j.status === 'done')).toBe(true);

    // Results endpoint returns all 3 done without teacher_report
    const resultsRes = await request(app)
      .get(`/submissions/results/${quiz.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(resultsRes.status).toBe(200);
    expect(resultsRes.body.results).toHaveLength(3);
    expect(resultsRes.body.results.every((r) => r.status === 'done' && r.analysis_available === true)).toBe(true);
    expect(JSON.stringify(resultsRes.body)).not.toContain('teacher_report');
    expect(JSON.stringify(resultsRes.body)).not.toContain('PRIVATE TEACHER REPORT');
  });

  it('retries a job whose AI fails twice then succeeds, ending done with attempts === 3', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T12:00:00.000Z'));

    const { app, db, tokenFor, aiMock } = await buildTestApp();
    const { createAnalysisWorker } = await import('../workers/analysisWorker.js');
    const { student, questions, quiz } = seedQuiz(db, 1, 'short');

    const submitRes = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({
        quiz_id: quiz.id,
        answers: [{ question_id: questions[0].id, answer_content: 'attempt me' }],
      });
    expect(submitRes.status).toBe(202);

    const err503 = Object.assign(new Error('AI service error (status 503)'), { status: 503 });
    aiMock.enqueueResponse(err503);
    aiMock.enqueueResponse(err503);
    aiMock.enqueueResponse(
      JSON.stringify({
        is_correct: true,
        root_gap: null,
        explanation: 'Recovered on attempt 3.',
        next_step: null,
        teacher_report: 'SECRET',
        confidence_score: 0.9,
      })
    );

    const worker = createAnalysisWorker({ db: db.client, concurrency: 2, maxAttempts: 3 });

    // Attempt 1 -> fails, re-queued with +10s run_after
    const p1 = await worker.pollOnce();
    expect(p1).toEqual({ claimed: 1, done: 0, retried: 1, failed: 0 });
    expect(db.getTable('analysis_jobs')[0].status).toBe('pending');
    expect(db.getTable('analysis_jobs')[0].attempts).toBe(1);
    expect(db.getTable('ai_analyses')).toHaveLength(0);

    // Polling before 10s elapses should not claim the job
    vi.advanceTimersByTime(5000);
    expect((await worker.pollOnce()).claimed).toBe(0);

    // Advance past 10s -> Attempt 2 fails, re-queued with +30s run_after
    vi.advanceTimersByTime(6000);
    const p2 = await worker.pollOnce();
    expect(p2).toEqual({ claimed: 1, done: 0, retried: 1, failed: 0 });
    expect(db.getTable('analysis_jobs')[0].attempts).toBe(2);

    // Polling at +15s should not claim
    vi.advanceTimersByTime(15000);
    expect((await worker.pollOnce()).claimed).toBe(0);

    // Advance past +30s -> Attempt 3 succeeds
    vi.advanceTimersByTime(16000);
    const p3 = await worker.pollOnce();
    expect(p3).toEqual({ claimed: 1, done: 1, retried: 0, failed: 0 });

    const finalJob = db.getTable('analysis_jobs')[0];
    expect(finalJob.status).toBe('done');
    expect(finalJob.attempts).toBe(3);
    expect(db.getTable('ai_analyses')).toHaveLength(1);
  });

  it('marks an always-failing job as failed with no ai_analyses row and analysis_available false in results', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T12:00:00.000Z'));

    const { app, db, tokenFor, aiMock } = await buildTestApp();
    const { createAnalysisWorker } = await import('../workers/analysisWorker.js');
    const { student, questions, quiz } = seedQuiz(db, 1, 'short');

    await request(app)
      .post('/submissions/quiz')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({
        quiz_id: quiz.id,
        answers: [{ question_id: questions[0].id, answer_content: 'Secret student text' }],
      });

    const err403 = Object.assign(new Error('AI service error (status 403)'), { status: 403 });
    aiMock.setError(err403);

    const worker = createAnalysisWorker({ db: db.client, concurrency: 2, maxAttempts: 3 });

    // Attempt 1 (also verifies 4xx provider configuration error log)
    await worker.pollOnce();
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining('AI provider configuration error')
    );

    vi.advanceTimersByTime(11_000);
    await worker.pollOnce();

    vi.advanceTimersByTime(31_000);
    const p3 = await worker.pollOnce();
    expect(p3).toEqual({ claimed: 1, done: 0, retried: 0, failed: 1 });

    const job = db.getTable('analysis_jobs')[0];
    expect(job.status).toBe('failed');
    expect(job.attempts).toBe(3);
    expect(job.last_error).not.toContain('Secret student text');
    expect(db.getTable('ai_analyses')).toHaveLength(0);

    const statusRes = await request(app)
      .get(`/submissions/status/${quiz.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(statusRes.body).toEqual({
      total: 1,
      submitted: 1,
      done: 0,
      failed: 1,
      pending: 0,
      completed: true,
    });

    const resultsRes = await request(app)
      .get(`/submissions/results/${quiz.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(resultsRes.status).toBe(200);
    expect(resultsRes.body.results).toHaveLength(1);
    expect(resultsRes.body.results[0]).toMatchObject({
      question_id: questions[0].id,
      status: 'failed',
      analysis_available: false,
      is_correct: null,
      root_gap: null,
      explanation: null,
      confidence_score: null,
    });
  });

  it('recovers stuck processing jobs older than 2 minutes while leaving fresh processing jobs alone', async () => {
    vi.useFakeTimers();
    const now = new Date('2026-06-01T12:05:00.000Z');
    vi.setSystemTime(now);

    const { db } = await buildTestApp();
    const { createAnalysisWorker } = await import('../workers/analysisWorker.js');
    const { student, questions, quiz } = seedQuiz(db, 2, 'short');

    const { submission: sStuck } = db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: questions[0].id,
      student_id: student.id,
      mode: 'pending',
    });
    const { submission: sFresh } = db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: questions[1].id,
      student_id: student.id,
      mode: 'pending',
    });

    db.makeAnalysisJob({
      submission_id: sStuck.id,
      status: 'processing',
      locked_at: new Date(now.getTime() - 3 * 60 * 1000).toISOString(), // 3 min old
    });
    db.makeAnalysisJob({
      submission_id: sFresh.id,
      status: 'processing',
      locked_at: new Date(now.getTime() - 30 * 1000).toISOString(), // 30s old
    });

    const worker = createAnalysisWorker({ db: db.client });
    const recovered = await worker.recoverStuckJobs();

    expect(recovered).toBe(1);
    const jobs = db.getTable('analysis_jobs');
    expect(jobs.find((j) => j.submission_id === sStuck.id).status).toBe('pending');
    expect(jobs.find((j) => j.submission_id === sStuck.id).locked_at).toBeNull();
    expect(jobs.find((j) => j.submission_id === sFresh.id).status).toBe('processing');
  });

  it('two workers racing over the same jobs process each job exactly once', async () => {
    const { app, db, tokenFor, aiMock } = await buildTestApp();
    const { createAnalysisWorker } = await import('../workers/analysisWorker.js');
    const { student, questions, quiz } = seedQuiz(db, 8, 'short');

    await request(app)
      .post('/submissions/quiz')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({
        quiz_id: quiz.id,
        answers: questions.map((q) => ({ question_id: q.id, answer_content: 'race me' })),
      });

    const workerA = createAnalysisWorker({ db: db.client, concurrency: 4 });
    const workerB = createAnalysisWorker({ db: db.client, concurrency: 4 });

    const [resA, resB] = await Promise.all([workerA.pollOnce(), workerB.pollOnce()]);

    expect(resA.claimed + resB.claimed).toBe(8);
    expect(resA.done + resB.done).toBe(8);
    expect(aiMock.callCount).toBe(8);
    expect(db.getTable('ai_analyses')).toHaveLength(8);
    expect(db.getTable('analysis_jobs').every((j) => j.status === 'done' && j.attempts === 1)).toBe(true);
  });

  it('never exceeds ANALYSIS_CONCURRENCY in-flight AI calls', async () => {
    const { app, db, tokenFor, aiMock } = await buildTestApp();
    const { createAnalysisWorker } = await import('../workers/analysisWorker.js');
    const { student, questions, quiz } = seedQuiz(db, 10, 'short');

    await request(app)
      .post('/submissions/quiz')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({
        quiz_id: quiz.id,
        answers: questions.map((q) => ({ question_id: q.id, answer_content: 'test' })),
      });

    let inFlight = 0;
    let peakInFlight = 0;

    aiMock.setResponse(async () => {
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 15));
      inFlight -= 1;
      return JSON.stringify({
        is_correct: true,
        root_gap: null,
        explanation: 'Nice!',
        next_step: null,
        teacher_report: 'SECRET',
        confidence_score: 0.9,
      });
    });

    const worker = createAnalysisWorker({ db: db.client, concurrency: 3 });
    // Poll until all 10 jobs are drained (concurrency*2 = 6 per poll)
    await worker.pollOnce();
    await worker.pollOnce();

    expect(peakInFlight).toBeLessThanOrEqual(3);
    expect(peakInFlight).toBeGreaterThanOrEqual(2);
    expect(db.getTable('analysis_jobs').every((j) => j.status === 'done')).toBe(true);
  });

  it('serialises concurrent updateStudentProfile calls for the same student:subject:topic via keyed lock', async () => {
    const { db } = await buildTestApp();
    const { updateStudentProfile } = await import('../services/studentProfileService.js');
    const student = db.makeStudent();

    // Fire 6 concurrent updates for the exact same (student, subject, topic)
    await Promise.all([
      updateStudentProfile(student.id, 'Mathematics', 'Fractions', true),
      updateStudentProfile(student.id, 'Mathematics', 'Fractions', false),
      updateStudentProfile(student.id, 'Mathematics', 'Fractions', true),
      updateStudentProfile(student.id, 'Mathematics', 'Fractions', true),
      updateStudentProfile(student.id, 'Mathematics', 'Fractions', false),
      updateStudentProfile(student.id, 'Mathematics', 'Fractions', true),
    ]);

    const profiles = db.getTable('student_profiles');
    expect(profiles).toHaveLength(1);
    expect(profiles[0].attempt_count).toBe(6);
  });
});
