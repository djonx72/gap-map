import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { buildTestApp } from './helpers/buildTestApp.js';

describe('Quizzes routes (/quizzes) and quiz-scoped submissions + insights regression', () => {
  let app;
  let db;
  let tokenFor;
  let aiMock;

  beforeEach(async () => {
    ({ app, db, tokenFor, aiMock } = await buildTestApp());
  });

  function seedClassroom() {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const otherTeacher = db.makeTeacher({ school_id: school.id, full_name: 'Mr. Other' });
    const student = db.makeStudent({ school_id: school.id });
    const outsiderStudent = db.makeStudent({ school_id: school.id, full_name: 'Outsider' });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    const otherCls = db.makeClass({ teacher_id: otherTeacher.id, school_id: school.id });
    db.enrollStudent(cls.id, student.id);
    return { school, teacher, otherTeacher, student, outsiderStudent, cls, otherCls };
  }

  it('only the owning teacher can create, view, edit, add/remove questions, and publish; other teachers and students get 403', async () => {
    const { teacher, otherTeacher, student, cls } = seedClassroom();
    const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id });

    // Student cannot create
    const studentCreate = await request(app)
      .post('/quizzes')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({ class_id: cls.id, title: 'Unauthorized' });
    expect(studentCreate.status).toBe(403);

    // Other teacher cannot create
    const otherCreate = await request(app)
      .post('/quizzes')
      .set('Authorization', `Bearer ${tokenFor(otherTeacher)}`)
      .send({ class_id: cls.id, title: 'Unauthorized' });
    expect(otherCreate.status).toBe(403);

    // Owning teacher creates draft quiz
    const createRes = await request(app)
      .post('/quizzes')
      .set('Authorization', `Bearer ${tokenFor(teacher)}`)
      .send({ class_id: cls.id, title: 'Week 1 Diagnostic' });
    expect(createRes.status).toBe(201);
    expect(createRes.body.quiz.status).toBe('draft');
    const quizId = createRes.body.quiz.id;

    // Other teacher & student cannot GET /quizzes/:id, PATCH, add/remove
    for (const actor of [otherTeacher, student]) {
      const auth = `Bearer ${tokenFor(actor)}`;
      expect((await request(app).get(`/quizzes/${quizId}`).set('Authorization', auth)).status).toBe(403);
      expect((await request(app).patch(`/quizzes/${quizId}`).set('Authorization', auth).send({ title: 'Hack' })).status).toBe(403);
      expect((await request(app).post(`/quizzes/${quizId}/questions`).set('Authorization', auth).send({ question_id: q1.id })).status).toBe(403);
      expect((await request(app).delete(`/quizzes/${quizId}/questions/${q1.id}`).set('Authorization', auth)).status).toBe(403);
    }

    // Owning teacher adds question, edits title, and publishes
    const addRes = await request(app)
      .post(`/quizzes/${quizId}/questions`)
      .set('Authorization', `Bearer ${tokenFor(teacher)}`)
      .send({ question_id: q1.id });
    expect(addRes.status).toBe(201);
    expect(addRes.body.quiz_question.position).toBe(1);

    const detailRes = await request(app)
      .get(`/quizzes/${quizId}`)
      .set('Authorization', `Bearer ${tokenFor(teacher)}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.quiz.questions).toHaveLength(1);
    expect(detailRes.body.quiz.questions[0].correct_answer).toBe(q1.correct_answer);

    const pubRes = await request(app)
      .patch(`/quizzes/${quizId}`)
      .set('Authorization', `Bearer ${tokenFor(teacher)}`)
      .send({ status: 'published' });
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.quiz.status).toBe('published');
  });

  it('keeps draft quizzes invisible to students in list and returns identical 404 for unknown, draft, and non-enrolled on /take', async () => {
    const { teacher, student, outsiderStudent, cls } = seedClassroom();
    const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, correct_answer: 'TOP_SECRET_42' });
    const draftQuiz = db.makeQuiz({ class_id: cls.id, title: 'Secret Draft', status: 'draft', question_ids: [q1.id] });
    const pubQuiz = db.makeQuiz({ class_id: cls.id, title: 'Public Quiz', status: 'published', question_ids: [q1.id] });
    const closedQuiz = db.makeQuiz({ class_id: cls.id, title: 'Closed Quiz', status: 'closed', question_ids: [q1.id] });

    // Teacher sees all 3 statuses
    const teacherList = await request(app)
      .get(`/quizzes?classId=${cls.id}`)
      .set('Authorization', `Bearer ${tokenFor(teacher)}`);
    expect(teacherList.status).toBe(200);
    expect(teacherList.body.quizzes.map((q) => q.title)).toEqual(['Secret Draft', 'Public Quiz', 'Closed Quiz']);

    // Enrolled student sees only published & closed (never draft)
    const studentList = await request(app)
      .get(`/quizzes?classId=${cls.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(studentList.status).toBe(200);
    expect(studentList.body.quizzes.map((q) => q.title)).toEqual(['Public Quiz', 'Closed Quiz']);

    // Unknown, draft, and non-enrolled all return identical 404 'Quiz not found.'
    const unknownTake = await request(app)
      .get(`/quizzes/${randomUUID()}/take`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    const draftTake = await request(app)
      .get(`/quizzes/${draftQuiz.id}/take`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    const outsiderTake = await request(app)
      .get(`/quizzes/${pubQuiz.id}/take`)
      .set('Authorization', `Bearer ${tokenFor(outsiderStudent)}`);

    expect(unknownTake.status).toBe(404);
    expect(draftTake.status).toBe(404);
    expect(outsiderTake.status).toBe(404);
    expect(unknownTake.body.error).toBe('Quiz not found.');
    expect(draftTake.body.error).toBe('Quiz not found.');
    expect(outsiderTake.body.error).toBe('Quiz not found.');

    // Closed quiz returns 403 'This quiz is closed.'
    const closedTake = await request(app)
      .get(`/quizzes/${closedQuiz.id}/take`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(closedTake.status).toBe(403);
    expect(closedTake.body.error).toBe('This quiz is closed.');

    // Published quiz returns ordered questions and NEVER includes correct_answer
    const okTake = await request(app)
      .get(`/quizzes/${pubQuiz.id}/take`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(okTake.status).toBe(200);
    expect(okTake.body.quiz.id).toBe(pubQuiz.id);
    expect(okTake.body.questions).toHaveLength(1);
    expect(okTake.body.questions[0]).not.toHaveProperty('correct_answer');
    expect(JSON.stringify(okTake.body)).not.toContain('correct_answer');
    expect(JSON.stringify(okTake.body)).not.toContain('TOP_SECRET_42');
  });

  it('enforces publish >= 1 question, allowed status transitions, draft-only question edits, same-class check, and duplicate check', async () => {
    const { teacher, otherTeacher, cls, otherCls } = seedClassroom();
    const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id });
    const q2 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id });
    const foreignQ = db.makeQuestion({ class_id: otherCls.id, teacher_id: otherTeacher.id });
    const auth = `Bearer ${tokenFor(teacher)}`;

    const quiz = db.makeQuiz({ class_id: cls.id, title: 'Quiz A', status: 'draft' });

    // Publishing with 0 questions fails with 400
    const emptyPub = await request(app)
      .patch(`/quizzes/${quiz.id}`)
      .set('Authorization', auth)
      .send({ status: 'published' });
    expect(emptyPub.status).toBe(400);

    // Illegal transition draft -> closed returns 409
    const draftToClosed = await request(app)
      .patch(`/quizzes/${quiz.id}`)
      .set('Authorization', auth)
      .send({ status: 'closed' });
    expect(draftToClosed.status).toBe(409);

    // Question from another class is rejected (400)
    const foreignAdd = await request(app)
      .post(`/quizzes/${quiz.id}/questions`)
      .set('Authorization', auth)
      .send({ question_id: foreignQ.id });
    expect(foreignAdd.status).toBe(400);

    // Add q1, then duplicate q1 -> 409
    expect((await request(app).post(`/quizzes/${quiz.id}/questions`).set('Authorization', auth).send({ question_id: q1.id })).status).toBe(201);
    expect((await request(app).post(`/quizzes/${quiz.id}/questions`).set('Authorization', auth).send({ question_id: q1.id })).status).toBe(409);

    // Publish succeeds
    expect((await request(app).patch(`/quizzes/${quiz.id}`).set('Authorization', auth).send({ status: 'published' })).status).toBe(200);

    // Add/remove after publish -> 409 "Published quizzes can't be edited."
    const addAfterPub = await request(app)
      .post(`/quizzes/${quiz.id}/questions`)
      .set('Authorization', auth)
      .send({ question_id: q2.id });
    expect(addAfterPub.status).toBe(409);
    expect(addAfterPub.body.error).toBe("Published quizzes can't be edited.");

    const removeAfterPub = await request(app)
      .delete(`/quizzes/${quiz.id}/questions/${q1.id}`)
      .set('Authorization', auth);
    expect(removeAfterPub.status).toBe(409);
    expect(removeAfterPub.body.error).toBe("Published quizzes can't be edited.");

    // Illegal transition published -> draft returns 409
    expect((await request(app).patch(`/quizzes/${quiz.id}`).set('Authorization', auth).send({ status: 'draft' })).status).toBe(409);

    // Title & due_at can still change while published, and published -> closed -> published works
    const closeRes = await request(app)
      .patch(`/quizzes/${quiz.id}`)
      .set('Authorization', auth)
      .send({ title: 'Quiz A (Closed)', due_at: '2026-12-20T00:00:00Z', status: 'closed' });
    expect(closeRes.status).toBe(200);
    expect(closeRes.body.quiz.status).toBe('closed');
    expect(closeRes.body.quiz.title).toBe('Quiz A (Closed)');

    // Illegal transition closed -> draft returns 409
    expect((await request(app).patch(`/quizzes/${quiz.id}`).set('Authorization', auth).send({ status: 'draft' })).status).toBe(409);

    // Reopen closed -> published succeeds
    const reopenRes = await request(app)
      .patch(`/quizzes/${quiz.id}`)
      .set('Authorization', auth)
      .send({ status: 'published' });
    expect(reopenRes.status).toBe(200);
    expect(reopenRes.body.quiz.status).toBe('published');
  });

  it('requires a published quiz for submission (draft->404, closed->403), rejects question_id outside quiz with 400, and keeps completed quizzes intact when new class questions are added', async () => {
    const { teacher, student, cls } = seedClassroom();
    const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, type: 'mcq', options: ['1', '2', '3', '4'], correct_answer: '4' });
    const qOutside = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, type: 'mcq', options: ['1', '2', '3', '4'], correct_answer: '2' });

    const draftQuiz = db.makeQuiz({ class_id: cls.id, title: 'Draft', status: 'draft', question_ids: [q1.id] });
    const closedQuiz = db.makeQuiz({ class_id: cls.id, title: 'Closed', status: 'closed', question_ids: [q1.id] });
    const pubQuiz = db.makeQuiz({ class_id: cls.id, title: 'Published', status: 'published', question_ids: [q1.id] });
    const auth = `Bearer ${tokenFor(student)}`;

    // Draft -> 404
    const draftSub = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', auth)
      .send({ quiz_id: draftQuiz.id, answers: [{ question_id: q1.id, answer_content: '4' }] });
    expect(draftSub.status).toBe(404);

    // Closed -> 403
    const closedSub = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', auth)
      .send({ quiz_id: closedQuiz.id, answers: [{ question_id: q1.id, answer_content: '4' }] });
    expect(closedSub.status).toBe(403);

    // Question outside the quiz -> 400 (whole request rejected, zero rows inserted)
    const outsideSub = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', auth)
      .send({
        quiz_id: pubQuiz.id,
        answers: [
          { question_id: q1.id, answer_content: '4' },
          { question_id: qOutside.id, answer_content: '2' },
        ],
      });
    expect(outsideSub.status).toBe(400);
    expect(db.getTable('submissions')).toHaveLength(0);

    // Valid submission completes pubQuiz (MCQ correct -> graded locally, pending: 0)
    const okSub = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', auth)
      .send({ quiz_id: pubQuiz.id, answers: [{ question_id: q1.id, answer_content: '4' }] });
    expect(okSub.status).toBe(202);
    expect(okSub.body).toEqual({ quiz_id: pubQuiz.id, total: 1, pending: 0 });

    // Teacher adds a brand-new question to the class
    const qNew = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, content: 'Brand new question' });
    expect(qNew.id).toBeDefined();

    // Student's completed quiz is completely unaffected
    const statusRes = await request(app)
      .get(`/submissions/status/${pubQuiz.id}`)
      .set('Authorization', auth);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body).toEqual({
      total: 1,
      submitted: 1,
      done: 1,
      failed: 0,
      pending: 0,
      completed: true,
      delayed: false,
      attempt_number: 1,
      attempts_used: 1,
      max_attempts: 1,
      can_retake: false,
    });

    const listRes = await request(app)
      .get(`/quizzes?classId=${cls.id}`)
      .set('Authorization', auth);
    const pubItem = listRes.body.quizzes.find((q) => q.id === pubQuiz.id);
    expect(pubItem).toMatchObject({ question_count: 1, answered_count: 1, completed: true });
  });

  it('insights regression: works with quiz_id present and keeps the latest submission when the same question appears in two quizzes', async () => {
    const { teacher, student, cls } = seedClassroom();
    const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, topic: 'Fractions', content: '1/2 + 1/2 = ?', correct_answer: '1' });

    const quiz1 = db.makeQuiz({ class_id: cls.id, title: 'Quiz 1', status: 'published', question_ids: [q1.id] });
    const quiz2 = db.makeQuiz({ class_id: cls.id, title: 'Quiz 2', status: 'published', question_ids: [q1.id] });

    // Earlier attempt in Quiz 1 was INCORRECT
    db.makeSubmissionWithAnalysis({
      quiz_id: quiz1.id,
      question_id: q1.id,
      student_id: student.id,
      answer_content: '2/4',
      submitted_at: '2026-01-10T10:00:00.000Z',
      mode: 'incorrect',
    });

    // Later attempt on the SAME question in Quiz 2 was CORRECT
    db.makeSubmissionWithAnalysis({
      quiz_id: quiz2.id,
      question_id: q1.id,
      student_id: student.id,
      answer_content: '1',
      submitted_at: '2026-01-15T10:00:00.000Z',
      mode: 'correct',
    });

    const dashRes = await request(app)
      .get(`/insights/${cls.id}/dashboard`)
      .set('Authorization', `Bearer ${tokenFor(teacher)}`);

    expect(dashRes.status).toBe(200);
    // Latest submission wins: 100% accuracy (1 correct out of 1 latest attempt), NOT 50%
    expect(dashRes.body.overview.total_analysed_answers).toBe(1);
    expect(dashRes.body.overview.class_accuracy).toBe(1);
    const studentRow = dashRes.body.heatmap.students.find((s) => s.id === student.id);
    expect(studentRow.cells.fractions.attempts).toBe(1);
    expect(studentRow.cells.fractions.correct).toBe(1);
    expect(studentRow.cells.fractions.accuracy).toBe(1);
  });
});
