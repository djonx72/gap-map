import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestApp } from './helpers/buildTestApp.js';

describe('Questions routes (/questions)', () => {
  let app;
  let db;
  let tokenFor;

  beforeEach(async () => {
    ({ app, db, tokenFor } = await buildTestApp());
  });

  it('prevents teacher B from creating or reading teacher A questions (403)', async () => {
    const school = db.makeSchool();
    const teacherA = db.makeTeacher({ school_id: school.id });
    const teacherB = db.makeTeacher({ school_id: school.id });
    const classA = db.makeClass({ teacher_id: teacherA.id, school_id: school.id });
    db.makeQuestion({ class_id: classA.id, teacher_id: teacherA.id });

    const createRes = await request(app)
      .post('/questions')
      .set('Authorization', `Bearer ${tokenFor(teacherB)}`)
      .send({
        class_id: classA.id,
        topic: 'Algebra',
        type: 'short',
        difficulty: 'easy',
        content: 'Solve x + 1 = 2',
        correct_answer: '1',
      });
    expect(createRes.status).toBe(403);

    const readRes = await request(app)
      .get(`/questions/${classA.id}`)
      .set('Authorization', `Bearer ${tokenFor(teacherB)}`);
    expect(readRes.status).toBe(403);
  });

  it('prevents non-teachers (students) from creating questions (403)', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    db.enrollStudent(cls.id, student.id);

    const res = await request(app)
      .post('/questions')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({
        class_id: cls.id,
        topic: 'Algebra',
        type: 'short',
        difficulty: 'easy',
        content: 'Solve x + 1 = 2',
        correct_answer: '1',
      });

    expect(res.status).toBe(403);
  });

  it('enforces MCQ validation (exactly 4 options, correct_answer match, and length limits)', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    const auth = `Bearer ${tokenFor(teacher)}`;

    // Fewer than 4 options
    const tooFew = await request(app)
      .post('/questions')
      .set('Authorization', auth)
      .send({
        class_id: cls.id,
        topic: 'Fractions',
        type: 'mcq',
        difficulty: 'easy',
        content: 'Half of 4?',
        correct_answer: '2',
        options: ['1', '2', '3'],
      });
    expect(tooFew.status).toBe(400);

    // More than 4 options
    const tooMany = await request(app)
      .post('/questions')
      .set('Authorization', auth)
      .send({
        class_id: cls.id,
        topic: 'Fractions',
        type: 'mcq',
        difficulty: 'easy',
        content: 'Half of 4?',
        correct_answer: '2',
        options: ['1', '2', '3', '4', '5'],
      });
    expect(tooMany.status).toBe(400);

    // correct_answer not matching any option
    const mismatch = await request(app)
      .post('/questions')
      .set('Authorization', auth)
      .send({
        class_id: cls.id,
        topic: 'Fractions',
        type: 'mcq',
        difficulty: 'easy',
        content: 'Half of 4?',
        correct_answer: '99',
        options: ['1', '2', '3', '4'],
      });
    expect(mismatch.status).toBe(400);

    // Option exceeds 300 chars
    const longOption = await request(app)
      .post('/questions')
      .set('Authorization', auth)
      .send({
        class_id: cls.id,
        topic: 'Fractions',
        type: 'mcq',
        difficulty: 'easy',
        content: 'Half of 4?',
        correct_answer: '2',
        options: ['1', '2', '3', 'x'.repeat(301)],
      });
    expect(longOption.status).toBe(400);

    // Topic exceeds 150 chars
    const longTopic = await request(app)
      .post('/questions')
      .set('Authorization', auth)
      .send({
        class_id: cls.id,
        topic: 'T'.repeat(151),
        type: 'short',
        difficulty: 'easy',
        content: 'Half of 4?',
        correct_answer: '2',
      });
    expect(longTopic.status).toBe(400);

    // Valid MCQ succeeds
    const valid = await request(app)
      .post('/questions')
      .set('Authorization', auth)
      .send({
        class_id: cls.id,
        topic: 'Fractions',
        type: 'mcq',
        difficulty: 'easy',
        content: 'Half of 4?',
        correct_answer: '2',
        options: ['1', '2', '3', '4'],
      });
    expect(valid.status).toBe(201);
  });

  it('student quiz endpoint never returns correct_answer for any type, excludes draft-only questions, and preserves creation order', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    db.enrollStudent(cls.id, student.id);

    const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, type: 'mcq', content: 'Q1 MCQ', correct_answer: '4', options: ['2', '4', '6', '8'] });
    const q2 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, type: 'short', content: 'Q2 Short', correct_answer: 'Paris' });
    const q3 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, type: 'long', content: 'Q3 Long', correct_answer: 'Photosynthesis converts light' });
    const q4 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, type: 'math', content: 'Q4 Math', correct_answer: 'x = 5' });
    const qDraftOnly = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, type: 'short', content: 'Draft-only secret', correct_answer: 'hidden' });
    const qUnassigned = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, type: 'short', content: 'Unassigned secret', correct_answer: 'hidden' });

    db.makeQuiz({
      class_id: cls.id,
      title: 'Published Quiz',
      status: 'published',
      question_ids: [q1.id, q2.id, q3.id, q4.id],
    });
    db.makeQuiz({
      class_id: cls.id,
      title: 'Draft Quiz',
      status: 'draft',
      question_ids: [qDraftOnly.id],
    });

    const res = await request(app)
      .get(`/questions/${cls.id}/quiz`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);

    expect(res.status).toBe(200);
    expect(res.body.questions.map((q) => q.id)).toEqual([q1.id, q2.id, q3.id, q4.id]);
    expect(res.body.questions.map((q) => q.id)).not.toContain(qDraftOnly.id);
    expect(res.body.questions.map((q) => q.id)).not.toContain(qUnassigned.id);

    for (const q of res.body.questions) {
      expect(q).not.toHaveProperty('correct_answer');
    }
    expect(JSON.stringify(res.body)).not.toContain('correct_answer');
  });

  it('student quiz endpoint returns 403 for unenrolled students and for teachers', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const unenrolled = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });

    const unenrolledRes = await request(app)
      .get(`/questions/${cls.id}/quiz`)
      .set('Authorization', `Bearer ${tokenFor(unenrolled)}`);
    expect(unenrolledRes.status).toBe(403);

    const teacherRes = await request(app)
      .get(`/questions/${cls.id}/quiz`)
      .set('Authorization', `Bearer ${tokenFor(teacher)}`);
    expect(teacherRes.status).toBe(403);
  });
});
