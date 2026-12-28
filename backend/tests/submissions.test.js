import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { buildTestApp } from './helpers/buildTestApp.js';

describe('Submissions routes (/submissions)', () => {
  let app;
  let db;
  let tokenFor;
  let aiMock;

  beforeEach(async () => {
    ({ app, db, tokenFor, aiMock } = await buildTestApp());
  });

  it('rejects submissions from a non-enrolled student with 403 and creates no rows or AI calls', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const outsider = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    const q = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id });
    const quiz = db.makeQuiz({ class_id: cls.id, status: 'published', question_ids: [q.id] });

    const res = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', `Bearer ${tokenFor(outsider)}`)
      .send({ quiz_id: quiz.id, answers: [{ question_id: q.id, answer_content: '4' }] });

    expect(res.status).toBe(403);
    expect(db.getTable('submissions')).toHaveLength(0);
    expect(db.getTable('analysis_jobs')).toHaveLength(0);
    expect(db.getTable('ai_analyses')).toHaveLength(0);
    expect(db.getTable('student_profiles')).toHaveLength(0);
    expect(aiMock.callCount).toBe(0);
  });

  it('accepts enrolled student submission with 202, queues pending job without calling AI, and handles double-submits without duplicates', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    db.enrollStudent(cls.id, student.id);
    const q = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, type: 'short', correct_answer: '4' });
    const quiz = db.makeQuiz({ class_id: cls.id, status: 'published', question_ids: [q.id] });

    const firstRes = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({ quiz_id: quiz.id, answers: [{ question_id: q.id, answer_content: '4' }] });

    expect(firstRes.status).toBe(202);
    expect(firstRes.body).toEqual({
      quiz_id: quiz.id,
      total: 1,
      pending: 1,
    });
    expect(aiMock.callCount).toBe(0);
    expect(db.getTable('submissions')).toHaveLength(1);
    expect(db.getTable('submissions')[0].quiz_id).toBe(quiz.id);
    expect(db.getTable('analysis_jobs')).toHaveLength(1);
    expect(db.getTable('analysis_jobs')[0].status).toBe('pending');
    expect(db.getTable('ai_analyses')).toHaveLength(0);

    // Duplicate submission creates no duplicate rows or jobs
    const dupRes = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({ quiz_id: quiz.id, answers: [{ question_id: q.id, answer_content: '4' }] });

    expect(dupRes.status).toBe(202);
    expect(dupRes.body).toEqual({
      quiz_id: quiz.id,
      total: 1,
      pending: 1,
    });
    expect(aiMock.callCount).toBe(0);
    expect(db.getTable('submissions')).toHaveLength(1);
    expect(db.getTable('analysis_jobs')).toHaveLength(1);
  });

  it('handles concurrent double-submits without errors or duplicate rows', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    db.enrollStudent(cls.id, student.id);
    const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, type: 'short' });
    const q2 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, type: 'short' });
    const quiz = db.makeQuiz({ class_id: cls.id, status: 'published', question_ids: [q1.id, q2.id] });

    const payload = {
      quiz_id: quiz.id,
      answers: [
        { question_id: q1.id, answer_content: '4' },
        { question_id: q2.id, answer_content: '5' },
      ],
    };

    const [r1, r2] = await Promise.all([
      request(app).post('/submissions/quiz').set('Authorization', `Bearer ${tokenFor(student)}`).send(payload),
      request(app).post('/submissions/quiz').set('Authorization', `Bearer ${tokenFor(student)}`).send(payload),
    ]);

    expect(r1.status).toBe(202);
    expect(r2.status).toBe(202);
    expect(db.getTable('submissions')).toHaveLength(2);
    expect(db.getTable('analysis_jobs')).toHaveLength(2);
  });

  it('returns 400 for >50 answers or an answer exceeding 2000 characters', async () => {
    const school = db.makeSchool();
    const student = db.makeStudent({ school_id: school.id });
    const auth = `Bearer ${tokenFor(student)}`;
    const quizId = randomUUID();

    const tooManyAnswers = Array.from({ length: 51 }, () => ({
      question_id: randomUUID(),
      answer_content: 'a',
    }));

    const tooManyRes = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', auth)
      .send({ quiz_id: quizId, answers: tooManyAnswers });
    expect(tooManyRes.status).toBe(400);

    const tooLongRes = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', auth)
      .send({
        quiz_id: quizId,
        answers: [{ question_id: randomUUID(), answer_content: 'x'.repeat(2001) }],
      });
    expect(tooLongRes.status).toBe(400);
  });

  it('returns 403 for teachers on all /submissions endpoints', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    const quiz = db.makeQuiz({ class_id: cls.id, status: 'published' });
    const auth = `Bearer ${tokenFor(teacher)}`;

    const submitRes = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', auth)
      .send({ quiz_id: quiz.id, answers: [{ question_id: randomUUID(), answer_content: '4' }] });
    expect(submitRes.status).toBe(403);

    const statusRes = await request(app)
      .get(`/submissions/status/${quiz.id}`)
      .set('Authorization', auth);
    expect(statusRes.status).toBe(403);

    const resultsRes = await request(app)
      .get(`/submissions/results/${quiz.id}`)
      .set('Authorization', auth);
    expect(resultsRes.status).toBe(403);
  });

  it('GET /submissions/status/:quizId reflects total, submitted, done, failed, pending, and completed accurately', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    db.enrollStudent(cls.id, student.id);

    const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id });
    const q2 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id });
    const q3 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id });
    const q4 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id });
    const quiz = db.makeQuiz({
      class_id: cls.id,
      status: 'published',
      question_ids: [q1.id, q2.id, q3.id, q4.id],
    });

    // Before any submission
    const emptyRes = await request(app)
      .get(`/submissions/status/${quiz.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body).toEqual({
      total: 4,
      submitted: 0,
      done: 0,
      failed: 0,
      pending: 0,
      completed: false,
      delayed: false,
      attempt_number: 1,
      attempts_used: 0,
      max_attempts: 1,
      can_retake: false,
    });

    // 1 done, 1 processing (counts as pending), 1 failed, 1 unanswered
    const { submission: s1 } = db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q1.id, student_id: student.id, mode: 'correct' });
    db.makeAnalysisJob({ submission_id: s1.id, status: 'done' });

    const { submission: s2 } = db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q2.id, student_id: student.id, mode: 'pending' });
    db.makeAnalysisJob({ submission_id: s2.id, status: 'processing', created_at: new Date().toISOString() });

    const { submission: s3 } = db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q3.id, student_id: student.id, mode: 'pending' });
    db.makeAnalysisJob({ submission_id: s3.id, status: 'failed' });

    const partialRes = await request(app)
      .get(`/submissions/status/${quiz.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);

    expect(partialRes.status).toBe(200);
    expect(partialRes.body).toEqual({
      total: 4,
      submitted: 3,
      done: 1,
      failed: 1,
      pending: 1,
      completed: false,
      delayed: false,
      attempt_number: 1,
      attempts_used: 1,
      max_attempts: 1,
      can_retake: false,
    });

    // Mark s2 done -> pending becomes 0, but q4 is still unanswered so completed stays false
    await db.client
      .from('analysis_jobs')
      .update({ status: 'done' })
      .eq('submission_id', s2.id);

    const completedRes = await request(app)
      .get(`/submissions/status/${quiz.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);

    expect(completedRes.status).toBe(200);
    expect(completedRes.body).toEqual({
      total: 4,
      submitted: 3,
      done: 2,
      failed: 1,
      pending: 0,
      completed: false,
      delayed: false,
      attempt_number: 1,
      attempts_used: 1,
      max_attempts: 1,
      can_retake: false,
    });

    // Stale pending job (> 60s old) sets delayed: true
    const { submission: s4 } = db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q4.id, student_id: student.id, mode: 'pending' });
    db.makeAnalysisJob({
      submission_id: s4.id,
      status: 'pending',
      created_at: new Date(Date.now() - 90_000).toISOString(),
    });
    const delayedRes = await request(app)
      .get(`/submissions/status/${quiz.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(delayedRes.status).toBe(200);
    expect(delayedRes.body.delayed).toBe(true);
    expect(delayedRes.body.pending).toBe(1);
    expect(delayedRes.body.completed).toBe(false);
  });

  it('GET /submissions/results/:quizId never contains teacher_report or correct_answer and handles done, pending, failed, and legacy fallback rows', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    db.enrollStudent(cls.id, student.id);

    const q1 = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      content: 'What is 1/2 + 1/2?',
      correct_answer: 'SECRET_ANSWER_1',
    });
    const q2 = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      content: 'What is 3 * 3?',
      correct_answer: 'SECRET_ANSWER_9',
    });
    const q3 = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      content: 'Pending question?',
      correct_answer: 'SECRET_ANSWER_3',
    });
    const q4 = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      content: 'Legacy fallback question?',
      correct_answer: 'SECRET_ANSWER_4',
    });
    const quiz = db.makeQuiz({
      class_id: cls.id,
      status: 'published',
      question_ids: [q1.id, q2.id, q3.id, q4.id],
    });

    const { submission: s1 } = db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q1.id, student_id: student.id, mode: 'correct' });
    db.makeAnalysisJob({ submission_id: s1.id, status: 'done' });

    const { submission: s2 } = db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q2.id, student_id: student.id, mode: 'pending' });
    db.makeAnalysisJob({ submission_id: s2.id, status: 'failed' });

    const { submission: s3 } = db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q3.id, student_id: student.id, mode: 'pending' });
    db.makeAnalysisJob({ submission_id: s3.id, status: 'processing' });

    const { submission: s4 } = db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q4.id, student_id: student.id, mode: 'fallback' });
    db.makeAnalysisJob({ submission_id: s4.id, status: 'done' });

    const res = await request(app)
      .get(`/submissions/results/${quiz.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);

    expect(res.status).toBe(200);
    expect(res.body.results).toHaveLength(4);

    // Q1: done & available
    expect(res.body.results[0]).toMatchObject({
      question_id: q1.id,
      status: 'done',
      analysis_available: true,
      is_correct: true,
      confidence_score: 0.95,
    });

    // Q2: failed -> analysis_available false, verdict fields null
    expect(res.body.results[1]).toMatchObject({
      question_id: q2.id,
      status: 'failed',
      analysis_available: false,
      is_correct: null,
      root_gap: null,
      explanation: null,
      confidence_score: null,
    });

    // Q3: processing -> status 'pending', analysis_available false
    expect(res.body.results[2]).toMatchObject({
      question_id: q3.id,
      status: 'pending',
      analysis_available: false,
      is_correct: null,
      root_gap: null,
      explanation: null,
      confidence_score: null,
    });

    // Q4: legacy fallback row (confidence 0 / FALLBACK_ROOT_GAP_PREFIX) -> analysis_available false
    expect(res.body.results[3]).toMatchObject({
      question_id: q4.id,
      analysis_available: false,
      is_correct: null,
      root_gap: null,
      explanation: null,
      confidence_score: null,
    });

    for (const item of res.body.results) {
      expect(item).not.toHaveProperty('teacher_report');
      expect(item).not.toHaveProperty('correct_answer');
    }

    const raw = JSON.stringify(res.body);
    expect(raw).not.toContain('teacher_report');
    expect(raw).not.toContain('INTERNAL TEACHER NOTE');
    expect(raw).not.toContain('correct_answer');
    expect(raw).not.toContain('SECRET_ANSWER_1');
    expect(raw).not.toContain('SECRET_ANSWER_9');
    expect(raw).not.toContain('SECRET_ANSWER_3');
    expect(raw).not.toContain('SECRET_ANSWER_4');
  });

  it('grades an all-correct MCQ quiz locally on submit with zero AI calls, pending: 0, and done jobs', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    db.enrollStudent(cls.id, student.id);

    const q1 = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      type: 'mcq',
      topic: 'Linear Equations',
      content: 'Solve: 2x = 8',
      options: ['2', '4', '6', '8'],
      correct_answer: '4',
    });
    const q2 = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      type: 'mcq',
      topic: 'Fractions',
      content: 'What is 1/2 + 1/2?',
      options: ['1/4', '1/2', '1', '2'],
      correct_answer: '1',
    });
    const q3 = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      type: 'mcq',
      topic: 'Geometry',
      content: 'How many sides does a hexagon have?',
      options: ['Five', 'Six', 'Seven', 'Eight'],
      correct_answer: 'Six',
    });
    const quiz = db.makeQuiz({
      class_id: cls.id,
      status: 'published',
      question_ids: [q1.id, q2.id, q3.id],
    });

    const res = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({
        quiz_id: quiz.id,
        answers: [
          { question_id: q1.id, answer_content: '4' },
          { question_id: q2.id, answer_content: ' 1 ' },
          { question_id: q3.id, answer_content: 'six' },
        ],
      });

    expect(res.status).toBe(202);
    expect(res.body).toEqual({ quiz_id: quiz.id, total: 3, pending: 0 });
    expect(aiMock.callCount).toBe(0);
    expect(aiMock.analyse).not.toHaveBeenCalled();
    expect(db.getTable('ai_analyses')).toHaveLength(3);
    expect(db.getTable('analysis_jobs').every((j) => j.status === 'done')).toBe(true);

    // Status reflects all 3 questions completed immediately
    const statusRes = await request(app)
      .get(`/submissions/status/${quiz.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body).toEqual({
      total: 3,
      submitted: 3,
      done: 3,
      failed: 0,
      pending: 0,
      completed: true,
      delayed: false,
      attempt_number: 1,
      attempts_used: 1,
      max_attempts: 1,
      can_retake: false,
    });

    // Results contain all 3 locally graded items without teacher_report
    const resultsRes = await request(app)
      .get(`/submissions/results/${quiz.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(resultsRes.status).toBe(200);
    expect(resultsRes.body.results).toHaveLength(3);
    expect(resultsRes.body.results.every((r) => r.is_correct === true && r.analysis_available === true)).toBe(true);
    expect(resultsRes.body.results.every((r) => !('teacher_report' in r))).toBe(true);
  });

  it('grades invalid MCQ locally (done) and queues wrong MCQ (pending) with zero AI calls inside the request', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    db.enrollStudent(cls.id, student.id);

    const qWrong = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      type: 'mcq',
      topic: 'Linear Equations',
      content: 'Solve: 2x + 3 = 11',
      options: ['x = 2', 'x = 4', 'x = 7', 'x = 8'],
      correct_answer: 'x = 4',
    });
    const qInvalid = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      type: 'mcq',
      topic: 'Fractions',
      content: 'What is 1/2 + 1/4?',
      options: ['1/4', '1/2', '3/4', '1'],
      correct_answer: '3/4',
    });
    const quiz = db.makeQuiz({
      class_id: cls.id,
      status: 'published',
      question_ids: [qWrong.id, qInvalid.id],
    });

    const res = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({
        quiz_id: quiz.id,
        answers: [
          { question_id: qWrong.id, answer_content: 'x = 7' },
          { question_id: qInvalid.id, answer_content: 'not an option' },
        ],
      });

    expect(res.status).toBe(202);
    expect(res.body).toEqual({ quiz_id: quiz.id, total: 2, pending: 1 });
    expect(aiMock.callCount).toBe(0);
    expect(db.getTable('ai_analyses')).toHaveLength(1);
    const jobs = db.getTable('analysis_jobs');
    expect(jobs.filter((j) => j.status === 'done')).toHaveLength(1);
    expect(jobs.filter((j) => j.status === 'pending')).toHaveLength(1);
  });
});
