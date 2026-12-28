import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { buildTestApp } from './helpers/buildTestApp.js';

const LOCKED_QUESTION_MSG =
  'This question has been used. Duplicate it to change the answer, options, type or concept.';
const SUBJECT_LOCK_MSG = "The subject can't change once students have submitted answers.";

describe('Edit and delete endpoints with history-preserving rules', () => {
  let app;
  let db;
  let tokenFor;

  beforeEach(async () => {
    ({ app, db, tokenFor } = await buildTestApp());
  });

  function seedBase() {
    const school = db.makeSchool({ school_name: 'Kumasi JHS', school_code: 'KUM-1' });
    const teacher = db.makeTeacher({ school_id: school.id, full_name: 'Ms. Mensah' });
    const otherTeacher = db.makeTeacher({ school_id: school.id, full_name: 'Mr. Other' });
    const student = db.makeStudent({ school_id: school.id, full_name: 'Kofi Boateng' });

    db.makeSubjectAlias('mathematics', 'Mathematics');
    const c1 = db.makeConcept({ subject: 'Mathematics', name: 'Adding fractions' });
    const c2 = db.makeConcept({ subject: 'Mathematics', name: 'Equivalent fractions' });

    const cls = db.makeClass({
      teacher_id: teacher.id,
      school_id: school.id,
      name: 'JHS 2A Maths',
      subject: 'Mathematics',
      class_code: 'EDIT77',
    });
    db.enrollStudent(cls.id, student.id);

    return { school, teacher, otherTeacher, student, cls, c1, c2 };
  }

  describe('1. PATCH /classes/:id and DELETE /classes/:id', () => {
    it('allows a legacy NULL class level to be assigned after questions and submissions exist', async () => {
      const { teacher, student, cls } = seedBase();
      const q = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id });
      const quiz = db.makeQuiz({ class_id: cls.id, status: 'published', question_ids: [q.id] });
      db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q.id, student_id: student.id, mode: 'correct' });

      const res = await request(app)
        .patch(`/classes/${cls.id}`)
        .set('Authorization', `Bearer ${tokenFor(teacher)}`)
        .send({ class_level: 'jhs_2' });

      expect(res.status).toBe(200);
      expect(res.body.class.class_level).toBe('jhs_2');
    });

    it('rejects changing an established class level once questions exist', async () => {
      const { teacher } = seedBase();
      const cls = db.makeClass({
        teacher_id: teacher.id,
        school_id: teacher.school_id,
        class_level: 'primary_4',
      });
      db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id });

      const res = await request(app)
        .patch(`/classes/${cls.id}`)
        .set('Authorization', `Bearer ${tokenFor(teacher)}`)
        .send({ class_level: 'primary_5' });

      expect(res.status).toBe(409);
      expect(res.body.error).toBe("The class level can't change once questions have been added.");
    });

    it('edits name and subject before submissions, locks subject with 409 after submissions, and soft-deletes with 204', async () => {
      const { teacher, otherTeacher, student, cls } = seedBase();
      const tAuth = `Bearer ${tokenFor(teacher)}`;
      const oAuth = `Bearer ${tokenFor(otherTeacher)}`;
      const sAuth = `Bearer ${tokenFor(student)}`;

      // Ownership and role checks
      expect(
        (await request(app).patch(`/classes/${cls.id}`).set('Authorization', oAuth).send({ name: 'Hack' })).status
      ).toBe(403);
      expect(
        (await request(app).patch(`/classes/${cls.id}`).set('Authorization', sAuth).send({ name: 'Hack' })).status
      ).toBe(403);
      expect(
        (await request(app).delete(`/classes/${cls.id}`).set('Authorization', oAuth)).status
      ).toBe(403);
      expect(
        (await request(app).delete(`/classes/${cls.id}`).set('Authorization', sAuth)).status
      ).toBe(403);

      // Before any submission: both name and subject can change
      const patchBefore = await request(app)
        .patch(`/classes/${cls.id}`)
        .set('Authorization', tAuth)
        .send({ name: '  <b>JHS 2A Honours</b> ', subject: 'Integrated Science' });
      expect(patchBefore.status).toBe(200);
      expect(patchBefore.body.class.name).toBe('JHS 2A Honours');
      expect(patchBefore.body.class.subject).toBe('Integrated Science');

      // Add a question + submission
      const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id });
      const quiz = db.makeQuiz({ class_id: cls.id, status: 'published', question_ids: [q1.id] });
      db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q1.id, student_id: student.id, mode: 'correct' });

      // After submission: subject change rejected with exact 409 message
      const subjectLocked = await request(app)
        .patch(`/classes/${cls.id}`)
        .set('Authorization', tAuth)
        .send({ subject: 'Mathematics' });
      expect(subjectLocked.status).toBe(409);
      expect(subjectLocked.body.error).toBe(SUBJECT_LOCK_MSG);

      // Name change is still allowed even with submissions
      const nameStillOk = await request(app)
        .patch(`/classes/${cls.id}`)
        .set('Authorization', tAuth)
        .send({ name: 'JHS 2A Science' });
      expect(nameStillOk.status).toBe(200);
      expect(nameStillOk.body.class.name).toBe('JHS 2A Science');

      // Soft-delete class -> 204, hidden from list and GET /classes/:id
      const delRes = await request(app).delete(`/classes/${cls.id}`).set('Authorization', tAuth);
      expect(delRes.status).toBe(204);

      const listAfter = await request(app).get('/classes').set('Authorization', tAuth);
      expect(listAfter.body.classes).toEqual([]);
      expect((await request(app).get(`/classes/${cls.id}`).set('Authorization', tAuth)).status).toBe(404);
    });
  });

  describe('2. PATCH /questions/:id, DELETE /questions/:id, and POST /questions/:id/duplicate', () => {
    it('allows full edit of unused question (with MCQ validation) and blocks structural edits on isLive-without-submissions and hasSubmissions with exact 409', async () => {
      const { teacher, otherTeacher, student, cls, c1, c2 } = seedBase();
      const tAuth = `Bearer ${tokenFor(teacher)}`;
      const oAuth = `Bearer ${tokenFor(otherTeacher)}`;
      const sAuth = `Bearer ${tokenFor(student)}`;

      const qUnused = db.makeQuestion({
        class_id: cls.id,
        teacher_id: teacher.id,
        topic: 'Fractions',
        type: 'short',
        difficulty: 'easy',
        content: 'What is 1/2 + 1/2?',
        correct_answer: '1',
        concept_id: c1.id,
      });

      // Ownership / role guards
      expect(
        (await request(app).patch(`/questions/${qUnused.id}`).set('Authorization', oAuth).send({ topic: 'X' })).status
      ).toBe(403);
      expect(
        (await request(app).patch(`/questions/${qUnused.id}`).set('Authorization', sAuth).send({ topic: 'X' })).status
      ).toBe(403);

      // Unused question: invalid MCQ edit rejected with 400 (creation validators re-run)
      const badMcq = await request(app)
        .patch(`/questions/${qUnused.id}`)
        .set('Authorization', tAuth)
        .send({ type: 'mcq', options: ['1', '2'], correct_answer: '1' });
      expect(badMcq.status).toBe(400);

      // Unused question: valid full edit (type -> mcq, 4 options, new answer, new concept)
      const fullEdit = await request(app)
        .patch(`/questions/${qUnused.id}`)
        .set('Authorization', tAuth)
        .send({
          topic: 'Equivalent Fractions',
          type: 'mcq',
          options: ['1/2', '2/4', '3/4', '1'],
          correct_answer: '2/4',
          difficulty: 'medium',
          explanation: 'Multiply top and bottom by 2.',
          concept_id: c2.id,
        });
      expect(fullEdit.status).toBe(200);
      expect(fullEdit.body.question).toMatchObject({
        topic: 'Equivalent Fractions',
        type: 'mcq',
        correct_answer: '2/4',
        concept_id: c2.id,
        concept_name: 'Equivalent fractions',
      });

      // Put qUnused in a PUBLISHED quiz with ZERO submissions (isLive-without-submissions!)
      db.makeQuiz({ class_id: cls.id, title: 'Live Empty Quiz', status: 'published', question_ids: [qUnused.id] });

      for (const lockedPatch of [
        { correct_answer: '1/2' },
        { options: ['1/2', '2/4', '3/4', '5/4'] },
        { type: 'short' },
        { concept_id: c1.id },
      ]) {
        const res = await request(app)
          .patch(`/questions/${qUnused.id}`)
          .set('Authorization', tAuth)
          .send(lockedPatch);
        expect(res.status).toBe(409);
        expect(res.body.error).toBe(LOCKED_QUESTION_MSG);
      }

      // Safe fields (topic, content, difficulty, explanation) STILL editable when live
      const safeLiveEdit = await request(app)
        .patch(`/questions/${qUnused.id}`)
        .set('Authorization', tAuth)
        .send({
          topic: 'Fractions Updated',
          content: 'Which fraction is equivalent to 1/2?',
          difficulty: 'hard',
          explanation: 'Check numerator/denominator ratio.',
        });
      expect(safeLiveEdit.status).toBe(200);
      expect(safeLiveEdit.body.question.topic).toBe('Fractions Updated');

      // Also test hasSubmissions (question with a submission in a draft quiz)
      const qSub = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, topic: 'Algebra', content: 'x+1=2', correct_answer: '1' });
      const draftQuiz = db.makeQuiz({ class_id: cls.id, title: 'Draft', status: 'draft', question_ids: [qSub.id] });
      db.makeSubmissionWithAnalysis({ quiz_id: draftQuiz.id, question_id: qSub.id, student_id: student.id, mode: 'correct' });

      const lockedBySub = await request(app)
        .patch(`/questions/${qSub.id}`)
        .set('Authorization', tAuth)
        .send({ correct_answer: '2' });
      expect(lockedBySub.status).toBe(409);
      expect(lockedBySub.body.error).toBe(LOCKED_QUESTION_MSG);
    });

    it('duplicates a question independently (same fields & concept_id, no quiz membership, no submissions)', async () => {
      const { teacher, student, cls, c1 } = seedBase();
      const tAuth = `Bearer ${tokenFor(teacher)}`;

      const orig = db.makeQuestion({
        class_id: cls.id,
        teacher_id: teacher.id,
        topic: 'Fractions',
        type: 'mcq',
        options: ['1/2', '1/3', '1/4', '1/5'],
        correct_answer: '1/2',
        explanation: 'Half is largest.',
        concept_id: c1.id,
      });
      const quiz = db.makeQuiz({ class_id: cls.id, status: 'published', question_ids: [orig.id] });
      db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: orig.id, student_id: student.id, mode: 'correct' });

      const dupRes = await request(app)
        .post(`/questions/${orig.id}/duplicate`)
        .set('Authorization', tAuth);
      expect(dupRes.status).toBe(201);
      const copy = dupRes.body.question;
      expect(copy.id).not.toBe(orig.id);
      expect(copy).toMatchObject({
        class_id: cls.id,
        topic: 'Fractions',
        type: 'mcq',
        options: ['1/2', '1/3', '1/4', '1/5'],
        correct_answer: '1/2',
        explanation: 'Half is largest.',
        concept_id: c1.id,
        concept_name: 'Adding fractions',
      });

      // Copy has NO quiz membership and NO submissions, so structural edits succeed on copy!
      const editCopy = await request(app)
        .patch(`/questions/${copy.id}`)
        .set('Authorization', tAuth)
        .send({ correct_answer: '1/3' });
      expect(editCopy.status).toBe(200);
      expect(editCopy.body.question.correct_answer).toBe('1/3');

      // Original is completely unaffected
      const qList = await request(app).get(`/questions/${cls.id}`).set('Authorization', tAuth);
      const origAfter = qList.body.questions.find((q) => q.id === orig.id);
      expect(origAfter.correct_answer).toBe('1/2');
    });

    it('DELETE /questions/:id removes & reorders draft quiz links without warning, and returns warning for live quiz questions', async () => {
      const { teacher, cls } = seedBase();
      const tAuth = `Bearer ${tokenFor(teacher)}`;

      const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, content: 'Q1' });
      const q2 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, content: 'Q2' });
      const q3 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, content: 'Q3' });
      const draftQuiz = db.makeQuiz({ class_id: cls.id, title: 'Draft', status: 'draft', question_ids: [q1.id, q2.id, q3.id] });
      const liveQuiz = db.makeQuiz({ class_id: cls.id, title: 'Live', status: 'published', question_ids: [q1.id, q3.id] });

      // Delete q2 (only in draft quiz) -> no warning, draft positions reordered to 1, 2
      const delDraftQ = await request(app).delete(`/questions/${q2.id}`).set('Authorization', tAuth);
      expect(delDraftQ.status).toBe(200);
      expect(delDraftQ.body.warning).toBeNull();

      const draftDetail = await request(app).get(`/quizzes/${draftQuiz.id}`).set('Authorization', tAuth);
      expect(draftDetail.body.quiz.questions.map((q) => ({ id: q.id, position: q.position }))).toEqual([
        { id: q1.id, position: 1 },
        { id: q3.id, position: 2 },
      ]);

      // Delete q1 (in live published quiz) -> succeeds with warning, hidden from live quiz
      const delLiveQ = await request(app).delete(`/questions/${q1.id}`).set('Authorization', tAuth);
      expect(delLiveQ.status).toBe(200);
      expect(typeof delLiveQ.body.warning).toBe('string');
      expect(delLiveQ.body.warning.length).toBeGreaterThan(10);

      const liveDetail = await request(app).get(`/quizzes/${liveQuiz.id}`).set('Authorization', tAuth);
      expect(liveDetail.body.quiz.questions.map((q) => q.id)).toEqual([q3.id]);
    });
  });

  describe('3. DELETE /quizzes/:id', () => {
    it('soft-deletes quizzes in draft, published, and closed states while preserving DB submissions', async () => {
      const { teacher, otherTeacher, student, cls } = seedBase();
      const tAuth = `Bearer ${tokenFor(teacher)}`;
      const oAuth = `Bearer ${tokenFor(otherTeacher)}`;
      const sAuth = `Bearer ${tokenFor(student)}`;

      const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id });
      const qzDraft = db.makeQuiz({ class_id: cls.id, title: 'D', status: 'draft', question_ids: [q1.id] });
      const qzPub = db.makeQuiz({ class_id: cls.id, title: 'P', status: 'published', question_ids: [q1.id] });
      const qzClosed = db.makeQuiz({ class_id: cls.id, title: 'C', status: 'closed', question_ids: [q1.id] });

      const { submission } = db.makeSubmissionWithAnalysis({
        quiz_id: qzPub.id,
        question_id: q1.id,
        student_id: student.id,
        mode: 'correct',
      });

      expect((await request(app).delete(`/quizzes/${qzPub.id}`).set('Authorization', oAuth)).status).toBe(403);
      expect((await request(app).delete(`/quizzes/${qzPub.id}`).set('Authorization', sAuth)).status).toBe(403);

      for (const qz of [qzDraft, qzPub, qzClosed]) {
        const res = await request(app).delete(`/quizzes/${qz.id}`).set('Authorization', tAuth);
        expect(res.status).toBe(204);
      }

      // Submissions stay in DB, but disappear from all views
      const { data: subRow } = await db.client.from('submissions').select('id').eq('id', submission.id).single();
      expect(subRow.id).toBe(submission.id);

      const overview = await request(app).get(`/insights/${cls.id}/overview`).set('Authorization', tAuth);
      expect(overview.body.total_analysed_answers).toBe(0);
      expect((await request(app).get(`/quizzes?classId=${cls.id}`).set('Authorization', tAuth)).body.quizzes).toEqual([]);
    });
  });

  describe('4. DELETE /classes/:id/students/:studentId (remove + rejoin)', () => {
    it('hard-deletes enrollment only, revokes access & hides from analytics, and restores history on rejoin', async () => {
      const { teacher, otherTeacher, student, cls } = seedBase();
      const tAuth = `Bearer ${tokenFor(teacher)}`;
      const oAuth = `Bearer ${tokenFor(otherTeacher)}`;
      const sAuth = `Bearer ${tokenFor(student)}`;

      const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, topic: 'Fractions' });
      const quiz = db.makeQuiz({ class_id: cls.id, status: 'published', question_ids: [q1.id] });
      const { submission } = db.makeSubmissionWithAnalysis({
        quiz_id: quiz.id,
        question_id: q1.id,
        student_id: student.id,
        mode: 'correct',
      });

      // Unknown / non-enrolled student -> 404; non-owner -> 403
      expect(
        (await request(app).delete(`/classes/${cls.id}/students/${randomUUID()}`).set('Authorization', tAuth)).status
      ).toBe(404);
      expect(
        (await request(app).delete(`/classes/${cls.id}/students/${student.id}`).set('Authorization', oAuth)).status
      ).toBe(403);

      // Remove student -> 204
      const remRes = await request(app)
        .delete(`/classes/${cls.id}/students/${student.id}`)
        .set('Authorization', tAuth);
      expect(remRes.status).toBe(204);

      // Removing again -> 404
      expect(
        (await request(app).delete(`/classes/${cls.id}/students/${student.id}`).set('Authorization', tAuth)).status
      ).toBe(404);

      // Submissions & analyses stay in DB
      const { data: subStillThere } = await db.client.from('submissions').select('id').eq('id', submission.id).single();
      expect(subStillThere.id).toBe(submission.id);

      // Student disappears from analytics immediately
      const heatmapRemoved = await request(app).get(`/insights/${cls.id}/heatmap`).set('Authorization', tAuth);
      expect(heatmapRemoved.body.students).toEqual([]);
      const rosterRemoved = await request(app).get(`/insights/${cls.id}/roster`).set('Authorization', tAuth);
      expect(rosterRemoved.body.students).toEqual([]);

      // Student loses access immediately on take, submit, status, results
      expect((await request(app).get(`/quizzes/${quiz.id}/take`).set('Authorization', sAuth)).status).toBe(404);
      expect(
        (await request(app).post('/submissions/quiz').set('Authorization', sAuth).send({
          quiz_id: quiz.id,
          answers: [{ question_id: q1.id, answer_content: '4' }],
        })).status
      ).toBe(403);
      expect((await request(app).get(`/submissions/status/${quiz.id}`).set('Authorization', sAuth)).status).toBe(403);
      expect((await request(app).get(`/submissions/results/${quiz.id}`).set('Authorization', sAuth)).status).toBe(403);

      // Student rejoins with class code -> history reappears in heatmap and overview
      const rejoinRes = await request(app)
        .post('/classes/join')
        .set('Authorization', sAuth)
        .send({ class_code: cls.class_code });
      expect(rejoinRes.status).toBe(201);

      const heatmapRejoined = await request(app).get(`/insights/${cls.id}/heatmap`).set('Authorization', tAuth);
      expect(heatmapRejoined.body.students).toHaveLength(1);
      expect(heatmapRejoined.body.students[0].id).toBe(student.id);
      expect(heatmapRejoined.body.students[0].answered_count).toBe(1);
      expect(heatmapRejoined.body.students[0].overall_accuracy).toBe(1);
    });
  });

  describe('5. Mid-quiz student submit when class, quiz, or question is hidden (clear 404, zero partial rows)', () => {
    it.each(['class', 'quiz', 'question'])(
      'returns 404 with zero submissions/jobs/analyses created when %s is hidden mid-quiz',
      async (target) => {
        const { teacher, student, cls } = seedBase();
        const tAuth = `Bearer ${tokenFor(teacher)}`;
        const sAuth = `Bearer ${tokenFor(student)}`;

        const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, content: 'Q1' });
        const q2 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, content: 'Q2' });
        const quiz = db.makeQuiz({ class_id: cls.id, status: 'published', question_ids: [q1.id, q2.id] });

        // Student starts taking quiz
        expect((await request(app).get(`/quizzes/${quiz.id}/take`).set('Authorization', sAuth)).status).toBe(200);

        // Teacher hides class, quiz, or q2 while student is mid-quiz
        if (target === 'class') {
          await request(app).delete(`/classes/${cls.id}`).set('Authorization', tAuth);
        } else if (target === 'quiz') {
          await request(app).delete(`/quizzes/${quiz.id}`).set('Authorization', tAuth);
        } else {
          await request(app).delete(`/questions/${q2.id}`).set('Authorization', tAuth);
        }

        // Student submits both q1 and q2 -> must reject cleanly with 404 and ZERO partial inserts!
        const subRes = await request(app)
          .post('/submissions/quiz')
          .set('Authorization', sAuth)
          .send({
            quiz_id: quiz.id,
            answers: [
              { question_id: q1.id, answer_content: '4' },
              { question_id: q2.id, answer_content: '4' },
            ],
          });

        expect(subRes.status).toBe(404);
        const { data: subs } = await db.client.from('submissions').select('id');
        const { data: jobs } = await db.client.from('analysis_jobs').select('id');
        expect(subs).toHaveLength(0);
        expect(jobs).toHaveLength(0);
      }
    );
  });

  describe('6. writeLimiter applies to edit/delete/duplicate endpoints', () => {
    it('returns 429 on the 31st write request for a teacher', async () => {
      const { teacher, cls } = seedBase();
      const tAuth = `Bearer ${tokenFor(teacher)}`;

      for (let i = 0; i < 30; i += 1) {
        const res = await request(app)
          .patch(`/classes/${cls.id}`)
          .set('Authorization', tAuth)
          .send({ name: `Name ${i}` });
        expect(res.status).toBe(200);
      }

      const thirtyFirst = await request(app)
        .patch(`/classes/${cls.id}`)
        .set('Authorization', tAuth)
        .send({ name: 'Rate limited' });
      expect(thirtyFirst.status).toBe(429);
    });
  });
});
