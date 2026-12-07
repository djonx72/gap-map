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

  it('skips answers from a non-enrolled student and creates no rows or AI calls', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const outsider = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    const q = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id });

    const res = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', `Bearer ${tokenFor(outsider)}`)
      .send({ answers: [{ question_id: q.id, answer_content: '4' }] });

    expect(res.status).toBe(200);
    expect(res.body.results).toEqual([]);
    expect(res.body.scored).toBe(0);
    expect(db.getTable('submissions')).toHaveLength(0);
    expect(db.getTable('ai_analyses')).toHaveLength(0);
    expect(db.getTable('student_profiles')).toHaveLength(0);
    expect(aiMock.callCount).toBe(0);
  });

  it('scores enrolled student submission, never leaks teacher_report, and skips duplicates', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    db.enrollStudent(cls.id, student.id);
    const q = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, correct_answer: '4' });

    const firstRes = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({ answers: [{ question_id: q.id, answer_content: '4' }] });

    expect(firstRes.status).toBe(200);
    expect(firstRes.body.scored).toBe(1);
    expect(firstRes.body.results).toHaveLength(1);
    expect(firstRes.body.results[0]).not.toHaveProperty('teacher_report');
    expect(JSON.stringify(firstRes.body)).not.toContain('teacher_report');
    expect(JSON.stringify(firstRes.body)).not.toContain('PRIVATE TEACHER REPORT');
    expect(aiMock.callCount).toBe(1);
    expect(db.getTable('submissions')).toHaveLength(1);
    expect(db.getTable('ai_analyses')).toHaveLength(1);

    // Duplicate submission is skipped without creating rows or calling Gemini again
    const dupRes = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({ answers: [{ question_id: q.id, answer_content: '4' }] });

    expect(dupRes.status).toBe(200);
    expect(dupRes.body.results).toEqual([]);
    expect(dupRes.body.scored).toBe(0);
    expect(aiMock.callCount).toBe(1);
    expect(db.getTable('submissions')).toHaveLength(1);
    expect(db.getTable('ai_analyses')).toHaveLength(1);
  });

  it('returns 400 for >50 answers or an answer exceeding 2000 characters', async () => {
    const school = db.makeSchool();
    const student = db.makeStudent({ school_id: school.id });
    const auth = `Bearer ${tokenFor(student)}`;

    const tooManyAnswers = Array.from({ length: 51 }, () => ({
      question_id: randomUUID(),
      answer_content: 'a',
    }));

    const tooManyRes = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', auth)
      .send({ answers: tooManyAnswers });
    expect(tooManyRes.status).toBe(400);

    const tooLongRes = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', auth)
      .send({
        answers: [{ question_id: randomUUID(), answer_content: 'x'.repeat(2001) }],
      });
    expect(tooLongRes.status).toBe(400);
  });

  it('returns 403 for teachers on all /submissions endpoints', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    const auth = `Bearer ${tokenFor(teacher)}`;

    const submitRes = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', auth)
      .send({ answers: [{ question_id: randomUUID(), answer_content: '4' }] });
    expect(submitRes.status).toBe(403);

    const statusRes = await request(app)
      .get(`/submissions/status/${cls.id}`)
      .set('Authorization', auth);
    expect(statusRes.status).toBe(403);

    const resultsRes = await request(app)
      .get(`/submissions/results/${cls.id}`)
      .set('Authorization', auth);
    expect(resultsRes.status).toBe(403);
  });

  it('GET /submissions/status/:classId reflects answered and analysed counts accurately', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    db.enrollStudent(cls.id, student.id);

    const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id });
    const q2 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id });
    const q3 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id });

    // 1 usable analysis, 1 fallback analysis (not counted as analysed), 1 unanswered
    db.makeSubmissionWithAnalysis({ question_id: q1.id, student_id: student.id, mode: 'correct' });
    db.makeSubmissionWithAnalysis({ question_id: q2.id, student_id: student.id, mode: 'fallback' });

    const partialRes = await request(app)
      .get(`/submissions/status/${cls.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);

    expect(partialRes.status).toBe(200);
    expect(partialRes.body).toEqual({ completed: false, answered: 1, total: 3 });

    // Complete q3 with usable analysis and mark q2 usable via direct DB update
    db.makeSubmissionWithAnalysis({ question_id: q3.id, student_id: student.id, mode: 'incorrect' });
    const q2Sub = db.getTable('submissions').find((s) => s.question_id === q2.id);
    await db.client
      .from('ai_analyses')
      .update({ root_gap: 'Sign error', confidence_score: 0.85 })
      .eq('submission_id', q2Sub.id);

    const fullRes = await request(app)
      .get(`/submissions/status/${cls.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);

    expect(fullRes.status).toBe(200);
    expect(fullRes.body).toEqual({ completed: true, answered: 3, total: 3 });
  });

  it('GET /submissions/results/:classId never contains teacher_report or correct_answer', async () => {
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

    db.makeSubmissionWithAnalysis({ question_id: q1.id, student_id: student.id, mode: 'correct' });
    db.makeSubmissionWithAnalysis({ question_id: q2.id, student_id: student.id, mode: 'incorrect' });

    const res = await request(app)
      .get(`/submissions/results/${cls.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);

    expect(res.status).toBe(200);
    expect(res.body.results).toHaveLength(2);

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
  });
});
