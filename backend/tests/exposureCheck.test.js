import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestApp } from './helpers/buildTestApp.js';

describe('Exposure check: pre-submission and student endpoints', () => {
  let app;
  let db;
  let tokenFor;

  beforeEach(async () => {
    ({ app, db, tokenFor } = await buildTestApp());
  });

  function seedClassWithSentinels() {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    db.enrollStudent(cls.id, student.id);

    const taggedConcept = db.makeConcept({
      subject: 'Mathematics',
      name: 'SENTINEL_CONCEPT_FRACTIONS',
    });

    const qMcq = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      type: 'mcq',
      topic: 'Fractions',
      content: 'What is 1/2 + 1/4?',
      options: ['1/4', '1/2', '3/4', '1'],
      correct_answer: '3/4',
      explanation: 'SENTINEL_QUESTION_EXPLANATION_MCQ',
      concept_id: taggedConcept.id,
    });

    const qShort = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      type: 'short',
      topic: 'Algebra',
      content: 'Solve 2x = 10',
      correct_answer: 'SENTINEL_CORRECT_ANSWER_SHORT',
      explanation: 'SENTINEL_QUESTION_EXPLANATION_SHORT',
      concept_id: taggedConcept.id,
    });

    const quiz = db.makeQuiz({
      class_id: cls.id,
      title: 'Diagnostic Quiz',
      status: 'published',
      question_ids: [qMcq.id, qShort.id],
    });

    return { teacher, student, cls, qMcq, qShort, quiz };
  }

  it('GET /quizzes/:id/take never returns explanation, correct_answer, or teacher_report', async () => {
    const { student, quiz } = seedClassWithSentinels();

    const res = await request(app)
      .get(`/quizzes/${quiz.id}/take`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);

    expect(res.status).toBe(200);
    expect(res.body.questions).toHaveLength(2);
    for (const q of res.body.questions) {
      expect(q).not.toHaveProperty('correct_answer');
      expect(q).not.toHaveProperty('explanation');
      expect(q).not.toHaveProperty('teacher_report');
      expect(q).not.toHaveProperty('concept_id');
      expect(q).not.toHaveProperty('concept_name');
    }
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('correct_answer');
    expect(serialized).not.toContain('explanation');
    expect(serialized).not.toContain('SENTINEL_QUESTION_EXPLANATION');
    expect(serialized).not.toContain('SENTINEL_CORRECT_ANSWER');
    expect(serialized).not.toContain('SENTINEL_CONCEPT_FRACTIONS');
    expect(serialized).not.toContain('concept_id');
    expect(serialized).not.toContain('concept_name');
    expect(serialized).not.toContain('teacher_report');
  });

  it('GET /questions/:classId/quiz never returns explanation, correct_answer, or teacher_report', async () => {
    const { student, cls } = seedClassWithSentinels();

    const res = await request(app)
      .get(`/questions/${cls.id}/quiz`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);

    expect(res.status).toBe(200);
    expect(res.body.questions).toHaveLength(2);
    for (const q of res.body.questions) {
      expect(q).not.toHaveProperty('correct_answer');
      expect(q).not.toHaveProperty('explanation');
      expect(q).not.toHaveProperty('teacher_report');
      expect(q).not.toHaveProperty('concept_id');
      expect(q).not.toHaveProperty('concept_name');
    }
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('correct_answer');
    expect(serialized).not.toContain('explanation');
    expect(serialized).not.toContain('SENTINEL_QUESTION_EXPLANATION');
    expect(serialized).not.toContain('SENTINEL_CORRECT_ANSWER');
    expect(serialized).not.toContain('SENTINEL_CONCEPT_FRACTIONS');
    expect(serialized).not.toContain('concept_id');
    expect(serialized).not.toContain('concept_name');
    expect(serialized).not.toContain('teacher_report');
  });

  it('GET /quizzes?classId=... (student quiz list) never returns explanation, correct_answer, or teacher_report', async () => {
    const { student, cls } = seedClassWithSentinels();

    const res = await request(app)
      .get(`/quizzes?classId=${cls.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);

    expect(res.status).toBe(200);
    expect(res.body.quizzes).toHaveLength(1);
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('correct_answer');
    expect(serialized).not.toContain('explanation');
    expect(serialized).not.toContain('SENTINEL_QUESTION_EXPLANATION');
    expect(serialized).not.toContain('SENTINEL_CORRECT_ANSWER');
    expect(serialized).not.toContain('SENTINEL_CONCEPT_FRACTIONS');
    expect(serialized).not.toContain('concept_id');
    expect(serialized).not.toContain('concept_name');
    expect(serialized).not.toContain('teacher_report');
  });

  it('no student endpoint returns teacher_report (including status and post-submission results)', async () => {
    const { student, qShort, quiz } = seedClassWithSentinels();

    const { submission } = db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: qShort.id,
      student_id: student.id,
      mode: 'incorrect',
      analysis: {
        next_step: 'Practise isolating x on one side.',
        teacher_report: 'SENTINEL_PRIVATE_TEACHER_REPORT',
      },
    });
    db.makeAnalysisJob({ submission_id: submission.id, status: 'done' });

    const statusRes = await request(app)
      .get(`/submissions/status/${quiz.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(statusRes.status).toBe(200);
    expect(JSON.stringify(statusRes.body)).not.toContain('teacher_report');
    expect(JSON.stringify(statusRes.body)).not.toContain('SENTINEL_PRIVATE_TEACHER_REPORT');

    const resultsRes = await request(app)
      .get(`/submissions/results/${quiz.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(resultsRes.status).toBe(200);
    expect(resultsRes.body.results).toHaveLength(1);

    const shortResult = resultsRes.body.results.find((r) => r.question_id === qShort.id);
    expect(shortResult.next_step).toBe('Practise isolating x on one side.');
    expect(shortResult).not.toHaveProperty('teacher_report');

    const serializedResults = JSON.stringify(resultsRes.body);
    expect(serializedResults).not.toContain('teacher_report');
    expect(serializedResults).not.toContain('SENTINEL_PRIVATE_TEACHER_REPORT');
  });
});
