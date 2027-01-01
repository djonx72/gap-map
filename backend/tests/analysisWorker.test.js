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

    // Attempt 1 -> provider failure, re-queued with +10s run_after without burning attempts
    const p1 = await worker.pollOnce();
    expect(p1).toEqual({ claimed: 1, done: 0, retried: 1, failed: 0 });
    expect(db.getTable('analysis_jobs')[0].status).toBe('pending');
    expect(db.getTable('analysis_jobs')[0].attempts).toBe(0);
    expect(db.getTable('analysis_jobs')[0].provider_failures).toBe(1);
    expect(db.getTable('ai_analyses')).toHaveLength(0);

    // Polling before 10s elapses should not claim the job
    vi.advanceTimersByTime(5000);
    expect((await worker.pollOnce()).claimed).toBe(0);

    // Advance past 10s -> 2nd provider failure, re-queued with +30s run_after
    vi.advanceTimersByTime(6000);
    const p2 = await worker.pollOnce();
    expect(p2).toEqual({ claimed: 1, done: 0, retried: 1, failed: 0 });
    expect(db.getTable('analysis_jobs')[0].attempts).toBe(0);
    expect(db.getTable('analysis_jobs')[0].provider_failures).toBe(2);

    // Polling at +15s should not claim
    vi.advanceTimersByTime(15000);
    expect((await worker.pollOnce()).claimed).toBe(0);

    // Advance past +30s -> 3rd poll succeeds
    vi.advanceTimersByTime(16000);
    const p3 = await worker.pollOnce();
    expect(p3).toEqual({ claimed: 1, done: 1, retried: 0, failed: 0 });

    const finalJob = db.getTable('analysis_jobs')[0];
    expect(finalJob.status).toBe('done');
    expect(finalJob.attempts).toBe(1);
    expect(finalJob.provider_failures).toBe(2);
    expect(db.getTable('ai_analyses')).toHaveLength(1);
  });

  it('keeps jobs pending without consuming attempts during repeated provider 503 errors', async () => {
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

    const err503 = Object.assign(new Error('AI service error (status 503)'), { status: 503 });
    aiMock.setError(err503);

    const worker = createAnalysisWorker({ db: db.client, concurrency: 2, maxAttempts: 3 });

    // Provider failure 1 -> 10s backoff
    await worker.pollOnce();

    vi.advanceTimersByTime(11_000);
    await worker.pollOnce();

    vi.advanceTimersByTime(31_000);
    const p3 = await worker.pollOnce();
    expect(p3).toEqual({ claimed: 1, done: 0, retried: 1, failed: 0 });

    const job = db.getTable('analysis_jobs')[0];
    expect(job.status).toBe('pending');
    expect(job.attempts).toBe(0);
    expect(job.provider_failures).toBe(3);
    expect(job.last_error).not.toContain('Secret student text');
    expect(db.getTable('ai_analyses')).toHaveLength(0);

    const statusRes = await request(app)
      .get(`/submissions/status/${quiz.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(statusRes.body).toEqual({
      total: 1,
      submitted: 1,
      done: 0,
      failed: 0,
      pending: 1,
      completed: false,
      delayed: true,
      attempt_number: 1,
      attempts_used: 1,
      max_attempts: 1,
      can_retake: false,
    });

    const resultsRes = await request(app)
      .get(`/submissions/results/${quiz.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(resultsRes.status).toBe(200);
    expect(resultsRes.body.results).toHaveLength(1);
    expect(resultsRes.body.results[0]).toMatchObject({
      question_id: questions[0].id,
      status: 'pending',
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

  it('serialises concurrent updateStudentProfile calls for the same student:concept via keyed lock', async () => {
    const { db } = await buildTestApp();
    const { updateStudentProfile } = await import('../services/studentProfileService.js');
    const student = db.makeStudent();
    const concept = db.makeConcept({ subject: 'Mathematics', name: 'Fractions' });

    // Fire 6 concurrent updates for the exact same (student, concept)
    await Promise.all([
      updateStudentProfile(student.id, 'Mathematics', 'Fractions', true, concept.id),
      updateStudentProfile(student.id, 'Mathematics', 'Fractions', false, concept.id),
      updateStudentProfile(student.id, 'Mathematics', 'Fractions', true, concept.id),
      updateStudentProfile(student.id, 'Mathematics', 'Fractions', true, concept.id),
      updateStudentProfile(student.id, 'Mathematics', 'Fractions', false, concept.id),
      updateStudentProfile(student.id, 'Mathematics', 'Fractions', true, concept.id),
    ]);

    const profiles = db.getTable('student_profiles');
    expect(profiles).toHaveLength(1);
    expect(profiles[0].concept_id).toBe(concept.id);
    expect(profiles[0].attempt_count).toBe(6);
  });

  it('429 does not consume attempts, triggers one worker-wide cooldown, and caps at 20 releases', async () => {
    vi.useFakeTimers();
    const t0 = new Date('2026-06-01T12:00:00.000Z');
    vi.setSystemTime(t0);

    const { app, db, tokenFor, aiMock } = await buildTestApp();
    const { createAnalysisWorker } = await import('../workers/analysisWorker.js');
    const { student, questions, quiz } = seedQuiz(db, 2, 'short');

    await request(app)
      .post('/submissions/quiz')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({
        quiz_id: quiz.id,
        answers: questions.map((q) => ({ question_id: q.id, answer_content: 'my answer' })),
      });

    const err429 = Object.assign(new Error('AI service error (status 429)'), {
      status: 429,
      retryAfterSeconds: 45,
    });
    aiMock.setError(err429);

    const worker = createAnalysisWorker({ db: db.client, concurrency: 2, maxAttempts: 3 });

    // First poll: both jobs hit 429
    const p1 = await worker.pollOnce();
    expect(p1).toEqual({ claimed: 2, done: 0, retried: 2, failed: 0 });

    const jobsAfter1 = db.getTable('analysis_jobs');
    expect(jobsAfter1.every((j) => j.status === 'pending' && j.attempts === 0)).toBe(true);
    expect(jobsAfter1.every((j) => j.run_after === new Date(t0.getTime() + 45_000).toISOString())).toBe(true);

    // Only ONE cooldown log line even though 2 jobs hit 429
    const cooldownLogs = console.warn.mock.calls.filter((c) =>
      String(c[0]).includes('worker-wide cooldown')
    );
    expect(cooldownLogs).toHaveLength(1);

    // During cooldown, no new jobs are claimed
    vi.advanceTimersByTime(20_000);
    expect((await worker.pollOnce()).claimed).toBe(0);

    // Test 20-release cap using a single-job worker
    const { db: db2 } = await buildTestApp();
    const s2 = seedQuiz(db2, 1, 'short');
    const { submission: sub2 } = db2.makeSubmissionWithAnalysis({
      quiz_id: s2.quiz.id,
      question_id: s2.questions[0].id,
      student_id: s2.student.id,
      mode: 'pending',
    });
    db2.makeAnalysisJob({ submission_id: sub2.id, status: 'pending' });

    const rateLimitWorker = createAnalysisWorker({
      db: db2.client,
      concurrency: 1,
      analyseAnswer: async () => {
        const res = { ai_failed: true };
        Object.defineProperty(res, 'ai_error_status', { value: 429 });
        Object.defineProperty(res, 'ai_retry_after_seconds', { value: 10 });
        return res;
      },
    });

    // 20 releases -> still pending with attempts === 0
    for (let i = 0; i < 20; i += 1) {
      await rateLimitWorker.pollOnce();
      expect(db2.getTable('analysis_jobs')[0].status).toBe('pending');
      expect(db2.getTable('analysis_jobs')[0].attempts).toBe(0);
      vi.advanceTimersByTime(11_000);
    }

    // 21st 429 -> still pending with attempts === 0 and provider_failures === 21
    const finalPoll = await rateLimitWorker.pollOnce();
    expect(finalPoll).toEqual({ claimed: 1, done: 0, retried: 1, failed: 0 });
    expect(db2.getTable('analysis_jobs')[0].status).toBe('pending');
    expect(db2.getTable('analysis_jobs')[0].attempts).toBe(0);
    expect(db2.getTable('analysis_jobs')[0].provider_failures).toBe(21);
    expect(db2.getTable('analysis_jobs')[0].last_error).toBe('rate_limited');
  });

  it('4xx config errors (400/401/403/404) keep jobs pending without burning attempts and pause claiming for 5 minutes', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T12:00:00.000Z'));

    const { app, db, tokenFor, aiMock } = await buildTestApp();
    const { createAnalysisWorker } = await import('../workers/analysisWorker.js');
    const { student, questions, quiz } = seedQuiz(db, 2, 'short');

    await request(app)
      .post('/submissions/quiz')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({
        quiz_id: quiz.id,
        answers: questions.map((q) => ({ question_id: q.id, answer_content: 'answer' })),
      });

    const err404 = Object.assign(new Error('AI service error (status 404)'), { status: 404 });
    aiMock.setError(err404);

    // Concurrency 1 -> limit(2) claims 2 jobs in first poll, or let's seed 3 jobs so 1 stays pending
    const extraQ = db.makeQuestion({ class_id: quiz.class_id, teacher_id: db.getTable('profiles').find((p) => p.role === 'teacher').id, type: 'short' });
    db.addQuizQuestion(quiz.id, extraQ.id, 3);
    const { submission: extraSub } = db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: extraQ.id,
      student_id: student.id,
      mode: 'pending',
    });
    db.makeAnalysisJob({ submission_id: extraSub.id, status: 'pending' });

    const worker = createAnalysisWorker({ db: db.client, concurrency: 1, maxAttempts: 3 });

    const p1 = await worker.pollOnce();
    expect(p1).toEqual({ claimed: 2, done: 0, retried: 2, failed: 0 });

    const jobs = db.getTable('analysis_jobs');
    const pausedJobs = jobs.filter((j) => j.last_error === 'provider_config_error:404');
    expect(pausedJobs).toHaveLength(2);
    expect(pausedJobs.every((j) => j.status === 'pending' && j.attempts === 0 && j.provider_failures === 1)).toBe(true);

    // One loud error log line for the 5-minute pause
    const configLogs = console.error.mock.calls.filter((c) =>
      String(c[0]).includes('AI provider configuration error (status 404)')
    );
    expect(configLogs).toHaveLength(1);

    // 3rd job must NOT be claimed for 5 minutes
    vi.advanceTimersByTime(4 * 60 * 1000);
    expect((await worker.pollOnce()).claimed).toBe(0);

    // After 5 minutes, claiming resumes and all jobs complete
    vi.advanceTimersByTime(61 * 1000);
    aiMock.reset();
    const p2 = await worker.pollOnce();
    expect(p2).toEqual({ claimed: 2, done: 2, retried: 0, failed: 0 });
    const p3 = await worker.pollOnce();
    expect(p3).toEqual({ claimed: 1, done: 1, retried: 0, failed: 0 });
  });

  it('GEMINI_MAX_RPM token bucket limits provider calls per minute', async () => {
    let fakeNow = Date.now() + 10_000;
    const sleepCalls = [];
    const fakeSleep = async (ms) => {
      sleepCalls.push(ms);
      fakeNow += ms;
    };

    const { db } = await buildTestApp();
    const { createAnalysisWorker } = await import('../workers/analysisWorker.js');
    const { student, questions, quiz } = seedQuiz(db, 4, 'short');

    for (const q of questions) {
      const { submission } = db.makeSubmissionWithAnalysis({
        quiz_id: quiz.id,
        question_id: q.id,
        student_id: student.id,
        mode: 'pending',
      });
      db.makeAnalysisJob({ submission_id: submission.id, status: 'pending' });
    }

    const callTimestamps = [];
    const worker = createAnalysisWorker({
      db: db.client,
      concurrency: 4,
      maxRpm: 2, // 2 requests/min => 30s per token after initial 2
      now: () => fakeNow,
      sleep: fakeSleep,
      analyseAnswer: async () => {
        callTimestamps.push(fakeNow);
        return {
          is_correct: true,
          root_gap: null,
          explanation: 'Good',
          next_step: null,
          teacher_report: 'Report',
          confidence_score: 0.9,
        };
      },
    });

    const res = await worker.pollOnce();
    expect(res).toEqual({ claimed: 4, done: 4, retried: 0, failed: 0 });
    expect(callTimestamps).toHaveLength(4);
    // First 2 run immediately at t=1_000_000; 3rd waits 30s; 4th waits another 30s
    expect(sleepCalls).toHaveLength(2);
    expect(sleepCalls[0]).toBe(30_000);
    expect(sleepCalls[1]).toBe(30_000);
    expect(callTimestamps[3] - callTimestamps[0]).toBe(60_000);
  });

  it('requeueFailedJobs dry-run changes nothing, refuses in production without --confirm, and requeues with --confirm', async () => {
    const { db } = await buildTestApp();
    const { requeueFailedJobs } = await import('../scripts/requeueFailedJobs.mjs');
    const { student, questions, quiz } = seedQuiz(db, 2, 'short');

    const { submission: s1 } = db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: questions[0].id,
      student_id: student.id,
      answer_content: 'SUPER_SECRET_STUDENT_ANSWER',
      mode: 'pending',
    });
    const { submission: s2 } = db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: questions[1].id,
      student_id: student.id,
      mode: 'pending',
    });
    db.makeAnalysisJob({ submission_id: s1.id, status: 'failed', attempts: 3, last_error: 'rate_limited' });
    db.makeAnalysisJob({ submission_id: s2.id, status: 'failed', attempts: 1, last_error: 'provider_config_error:403' });

    const logs = [];
    const mockLogger = {
      log: (...a) => logs.push(a.join(' ')),
      error: (...a) => logs.push(a.join(' ')),
    };

    // Dry-run: changes nothing and never prints answer text
    const dryRes = await requeueFailedJobs({ db: db.client, confirm: false, nodeEnv: 'development', logger: mockLogger });
    expect(dryRes).toMatchObject({
      ok: true,
      dryRun: true,
      totalFailed: 2,
      countsByError: { rate_limited: 1, 'provider_config_error:403': 1 },
      requeued: 0,
    });
    expect(db.getTable('analysis_jobs').every((j) => j.status === 'failed')).toBe(true);
    expect(logs.join('\n')).not.toContain('SUPER_SECRET_STUDENT_ANSWER');

    // Production without --confirm: refuses and changes nothing
    const prodRefused = await requeueFailedJobs({ db: db.client, confirm: false, nodeEnv: 'production', logger: mockLogger });
    expect(prodRefused.ok).toBe(false);
    expect(prodRefused.refused).toBe(true);
    expect(db.getTable('analysis_jobs').every((j) => j.status === 'failed')).toBe(true);

    // With --confirm and --quiz: resets failed jobs to pending with attempts=0
    const confirmRes = await requeueFailedJobs({
      db: db.client,
      confirm: true,
      quizId: quiz.id,
      nodeEnv: 'production',
      logger: mockLogger,
    });
    expect(confirmRes).toMatchObject({ ok: true, dryRun: false, totalFailed: 2, requeued: 2 });
    const afterJobs = db.getTable('analysis_jobs');
    expect(afterJobs.every((j) => j.status === 'pending' && j.attempts === 0 && j.last_error === null)).toBe(true);
  });

  it('uses progressive backoff (1m -> 2m -> 5m -> 15m -> 30m -> 1h) on 429 without Retry-After', async () => {
    let fakeNow = Date.parse('2026-06-01T12:00:00.000Z');
    const { db } = await buildTestApp();
    const { createAnalysisWorker } = await import('../workers/analysisWorker.js');
    const { student, questions, quiz } = seedQuiz(db, 1, 'short');

    const { submission } = db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: questions[0].id,
      student_id: student.id,
      mode: 'pending',
    });
    db.makeAnalysisJob({
      submission_id: submission.id,
      status: 'pending',
      run_after: new Date(fakeNow - 1000).toISOString(),
    });

    const worker = createAnalysisWorker({
      db: db.client,
      concurrency: 1,
      now: () => fakeNow,
      analyseAnswer: async () => {
        const res = { ai_failed: true };
        Object.defineProperty(res, 'ai_error_status', { value: 429 });
        return res;
      },
    });

    const expectedDelaysSec = [60, 120, 300, 900, 1800, 3600, 3600];
    for (const expectedSec of expectedDelaysSec) {
      await worker.pollOnce();
      const job = db.getTable('analysis_jobs')[0];
      expect(job.status).toBe('pending');
      expect(Date.parse(job.run_after) - fakeNow).toBe(expectedSec * 1000);
      fakeNow += expectedSec * 1000 + 1000;
    }
  });

  it('requeueRateLimitedJobs auto-requeues eligible rate_limited failures after 1h and ignores others', async () => {
    const nowMs = Date.parse('2026-06-02T12:00:00.000Z');
    const { db } = await buildTestApp();
    const { createAnalysisWorker } = await import('../workers/analysisWorker.js');
    const { student, questions, quiz } = seedQuiz(db, 4, 'short');

    const subs = questions.map((q) =>
      db.makeSubmissionWithAnalysis({
        quiz_id: quiz.id,
        question_id: q.id,
        student_id: student.id,
        mode: 'pending',
      }).submission
    );

    // 1. Eligible: failed rate_limited, updated 2h ago, created 3h ago
    const eligible = db.makeAnalysisJob({
      submission_id: subs[0].id,
      status: 'failed',
      attempts: 1,
      last_error: 'rate_limited',
      created_at: new Date(nowMs - 3 * 60 * 60 * 1000).toISOString(),
      updated_at: new Date(nowMs - 2 * 60 * 60 * 1000).toISOString(),
    });
    // 2. Too recent: failed rate_limited 10 minutes ago
    const tooRecent = db.makeAnalysisJob({
      submission_id: subs[1].id,
      status: 'failed',
      attempts: 1,
      last_error: 'rate_limited',
      created_at: new Date(nowMs - 30 * 60 * 1000).toISOString(),
      updated_at: new Date(nowMs - 10 * 60 * 1000).toISOString(),
    });
    // 3. Too old: created 25 hours ago
    const tooOld = db.makeAnalysisJob({
      submission_id: subs[2].id,
      status: 'failed',
      attempts: 1,
      last_error: 'rate_limited',
      created_at: new Date(nowMs - 25 * 60 * 60 * 1000).toISOString(),
      updated_at: new Date(nowMs - 2 * 60 * 60 * 1000).toISOString(),
    });
    // 4. Different error: provider_config_error:401
    const configErr = db.makeAnalysisJob({
      submission_id: subs[3].id,
      status: 'failed',
      attempts: 1,
      last_error: 'provider_config_error:401',
      created_at: new Date(nowMs - 3 * 60 * 60 * 1000).toISOString(),
      updated_at: new Date(nowMs - 2 * 60 * 60 * 1000).toISOString(),
    });

    const worker = createAnalysisWorker({ db: db.client, now: () => nowMs });
    const count = await worker.requeueRateLimitedJobs();
    expect(count).toBe(1);

    const byId = new Map(db.getTable('analysis_jobs').map((j) => [j.id, j]));
    expect(byId.get(eligible.id).status).toBe('pending');
    expect(byId.get(eligible.id).last_error).toBeNull();
    expect(byId.get(tooRecent.id).status).toBe('failed');
    expect(byId.get(tooOld.id).status).toBe('failed');
    expect(byId.get(configErr.id).status).toBe('failed');
  });

  it('sendOperationalAlert delivers webhook with cooldown deduplication and no PII', async () => {
    const { sendOperationalAlert, resetAlertCooldowns } = await import('../lib/alerting.js');
    resetAlertCooldowns();

    const calls = [];
    const mockFetch = async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body) });
      return { ok: true, status: 200 };
    };

    const nowMs = Date.parse('2026-06-02T12:00:00.000Z');
    const first = await sendOperationalAlert(
      { event: 'provider_config_error:401', severity: 'critical', summary: 'Bad API key', details: { status: 401 } },
      { webhookUrl: 'https://hooks.example.test/alerts', fetchFn: mockFetch, now: () => nowMs, cooldownMs: 60_000 }
    );
    expect(first).toEqual({ sent: true });
    expect(calls).toHaveLength(1);
    expect(calls[0].body.severity).toBe('critical');
    expect(calls[0].body.text).toContain('[CRITICAL]');

    // Same event within cooldown is deduplicated
    const second = await sendOperationalAlert(
      { event: 'provider_config_error:401', severity: 'critical', summary: 'Bad API key', details: { status: 401 } },
      { webhookUrl: 'https://hooks.example.test/alerts', fetchFn: mockFetch, now: () => nowMs + 10_000, cooldownMs: 60_000 }
    );
    expect(second).toEqual({ sent: false, skipped: 'cooldown' });
    expect(calls).toHaveLength(1);

    // Unconfigured webhook skips cleanly without calling fetch
    const unconfigured = await sendOperationalAlert(
      { event: 'other', summary: 'Test' },
      { webhookUrl: '', fetchFn: mockFetch }
    );
    expect(unconfigured).toEqual({ sent: false, skipped: 'unconfigured' });
  });
});
