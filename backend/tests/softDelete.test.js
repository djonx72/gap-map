import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { buildTestApp } from './helpers/buildTestApp.js';
import { createAnalysisWorker } from '../workers/analysisWorker.js';
import { requeueFailedJobs } from '../scripts/requeueFailedJobs.mjs';
import { summarizeFlaggedConcepts } from '../scripts/flaggedConcepts.mjs';

describe('Soft-delete foundation (0011_soft_delete)', () => {
  let app;
  let db;
  let tokenFor;

  beforeEach(async () => {
    ({ app, db, tokenFor } = await buildTestApp());
  });

  function seedFullGraph() {
    const school = db.makeSchool({ school_name: 'Accra JHS', school_code: 'ACC-SD' });
    const teacher = db.makeTeacher({ school_id: school.id, full_name: 'Ms. Mensah' });
    const student = db.makeStudent({ school_id: school.id, full_name: 'Kofi Student' });
    const joiningStudent = db.makeStudent({ school_id: school.id, full_name: 'Ama Joiner' });

    const cls = db.makeClass({
      teacher_id: teacher.id,
      school_id: school.id,
      name: 'JHS 2A Maths',
      subject: 'Mathematics',
      class_code: 'KEEP99',
    });
    const otherActiveClass = db.makeClass({
      teacher_id: teacher.id,
      school_id: school.id,
      name: 'JHS 2B Maths',
      subject: 'Mathematics',
      class_code: 'ACTV88',
    });

    db.enrollStudent(cls.id, student.id);

    const q1 = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      topic: 'Fractions',
      content: 'What is 1/2 + 1/4?',
      correct_answer: '3/4',
    });
    const q2 = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      topic: 'Algebra',
      content: 'Solve x + 2 = 5',
      correct_answer: '3',
    });

    const publishedQuiz = db.makeQuiz({
      class_id: cls.id,
      title: 'Published Quiz 1',
      status: 'published',
      question_ids: [q1.id, q2.id],
    });

    const draftQuiz = db.makeQuiz({
      class_id: cls.id,
      title: 'Draft Quiz',
      status: 'draft',
      question_ids: [q1.id],
    });

    const { submission: sub1 } = db.makeSubmissionWithAnalysis({
      quiz_id: publishedQuiz.id,
      question_id: q1.id,
      student_id: student.id,
      mode: 'correct',
    });
    const { submission: sub2 } = db.makeSubmissionWithAnalysis({
      quiz_id: publishedQuiz.id,
      question_id: q2.id,
      student_id: student.id,
      mode: 'incorrect',
    });

    return {
      school,
      teacher,
      student,
      joiningStudent,
      cls,
      otherActiveClass,
      q1,
      q2,
      publishedQuiz,
      draftQuiz,
      sub1,
      sub2,
    };
  }

  describe('1. Soft-deleted CLASS is invisible across every endpoint and code stays reserved', () => {
    it('hides soft-deleted class from listings, browse, join (generic 404), direct fetches, quizzes, submissions, and insights', async () => {
      const {
        teacher,
        student,
        joiningStudent,
        cls,
        otherActiveClass,
        q1,
        publishedQuiz,
        draftQuiz,
      } = seedFullGraph();

      const tAuth = `Bearer ${tokenFor(teacher)}`;
      const sAuth = `Bearer ${tokenFor(student)}`;
      const jAuth = `Bearer ${tokenFor(joiningStudent)}`;

      // Soft-delete the class
      await db.client
        .from('classes')
        .update({ deleted_at: '2026-06-01T10:00:00Z' })
        .eq('id', cls.id);

      // Teacher class list excludes deleted class
      const listRes = await request(app).get('/classes').set('Authorization', tAuth);
      expect(listRes.status).toBe(200);
      expect(listRes.body.classes.map((c) => c.id)).toEqual([otherActiveClass.id]);

      // Student school browse excludes deleted class
      const browseRes = await request(app).get('/classes/school').set('Authorization', jAuth);
      expect(browseRes.status).toBe(200);
      expect(browseRes.body.classes.map((c) => c.id)).toEqual([otherActiveClass.id]);

      // Join by deleted class_code returns identical 404 body as unknown code
      const unknownJoin = await request(app)
        .post('/classes/join')
        .set('Authorization', jAuth)
        .send({ class_code: 'ZZZZ99' });
      const deletedJoin = await request(app)
        .post('/classes/join')
        .set('Authorization', jAuth)
        .send({ class_code: 'KEEP99' });
      expect(deletedJoin.status).toBe(404);
      expect(deletedJoin.body).toEqual(unknownJoin.body);

      // Deleted class_code stays reserved (unique constraint still prevents reuse)
      const dupInsert = await db.client.from('classes').insert([
        {
          name: 'Reuse Attempt',
          subject: 'Mathematics',
          teacher_id: teacher.id,
          school_id: cls.school_id,
          class_code: 'KEEP99',
        },
      ]);
      expect(dupInsert.error?.code).toBe('23505');

      // Table-driven endpoint invisibility checks for the soft-deleted class
      const cases = [
        { name: 'GET /classes/:id (teacher)', method: 'get', path: `/classes/${cls.id}`, auth: tAuth, expected: 404 },
        { name: 'GET /classes/:id (student)', method: 'get', path: `/classes/${cls.id}`, auth: sAuth, expected: 404 },
        {
          name: 'POST /questions',
          method: 'post',
          path: '/questions',
          auth: tAuth,
          body: { class_id: cls.id, topic: 'Fractions', type: 'short', difficulty: 'easy', content: 'Q?', correct_answer: '1' },
          expected: 403,
        },
        { name: 'GET /questions/:classId (teacher)', method: 'get', path: `/questions/${cls.id}`, auth: tAuth, expected: 403 },
        { name: 'GET /questions/:classId/quiz (student)', method: 'get', path: `/questions/${cls.id}/quiz`, auth: sAuth, expected: 404 },
        { name: 'POST /quizzes', method: 'post', path: '/quizzes', auth: tAuth, body: { class_id: cls.id, title: 'New Q' }, expected: 403 },
        { name: 'GET /quizzes?classId= (teacher)', method: 'get', path: `/quizzes?classId=${cls.id}`, auth: tAuth, expected: 403 },
        { name: 'GET /quizzes?classId= (student)', method: 'get', path: `/quizzes?classId=${cls.id}`, auth: sAuth, expected: 404 },
        { name: 'GET /quizzes/:id (teacher)', method: 'get', path: `/quizzes/${publishedQuiz.id}`, auth: tAuth, expected: 404 },
        { name: 'PATCH /quizzes/:id (teacher)', method: 'patch', path: `/quizzes/${draftQuiz.id}`, auth: tAuth, body: { title: 'Renamed' }, expected: 404 },
        { name: 'POST /quizzes/:id/questions', method: 'post', path: `/quizzes/${draftQuiz.id}/questions`, auth: tAuth, body: { question_id: q1.id }, expected: 404 },
        { name: 'DELETE /quizzes/:id/questions/:qId', method: 'delete', path: `/quizzes/${draftQuiz.id}/questions/${q1.id}`, auth: tAuth, expected: 404 },
        { name: 'GET /quizzes/:id/take (student)', method: 'get', path: `/quizzes/${publishedQuiz.id}/take`, auth: sAuth, expected: 404 },
        {
          name: 'POST /submissions/quiz (student)',
          method: 'post',
          path: '/submissions/quiz',
          auth: sAuth,
          body: { quiz_id: publishedQuiz.id, answers: [{ question_id: q1.id, answer_content: '3/4' }] },
          expected: 404,
        },
        { name: 'GET /submissions/status/:quizId', method: 'get', path: `/submissions/status/${publishedQuiz.id}`, auth: sAuth, expected: 404 },
        { name: 'GET /submissions/results/:quizId', method: 'get', path: `/submissions/results/${publishedQuiz.id}`, auth: sAuth, expected: 404 },
        { name: 'GET /insights/:classId/roster', method: 'get', path: `/insights/${cls.id}/roster`, auth: tAuth, expected: 403 },
        { name: 'GET /insights/:classId/dashboard', method: 'get', path: `/insights/${cls.id}/dashboard`, auth: tAuth, expected: 403 },
        { name: 'GET /insights/:classId/overview', method: 'get', path: `/insights/${cls.id}/overview`, auth: tAuth, expected: 403 },
        { name: 'GET /insights/:classId/heatmap', method: 'get', path: `/insights/${cls.id}/heatmap`, auth: tAuth, expected: 403 },
        { name: 'GET /insights/:classId/students/:studentId', method: 'get', path: `/insights/${cls.id}/students/${student.id}`, auth: tAuth, expected: 403 },
        { name: 'GET /insights/:classId/topic', method: 'get', path: `/insights/${cls.id}/topic?key=fractions`, auth: tAuth, expected: 403 },
        { name: 'GET /insights/:classId/report', method: 'get', path: `/insights/${cls.id}/report`, auth: tAuth, expected: 403 },
        { name: 'POST /insights/:classId/report', method: 'post', path: `/insights/${cls.id}/report`, auth: tAuth, expected: 403 },
        { name: 'POST /insights/:classId/retry-analysis', method: 'post', path: `/insights/${cls.id}/retry-analysis`, auth: tAuth, expected: 403 },
      ];

      for (const c of cases) {
        let req = request(app)[c.method](c.path).set('Authorization', c.auth);
        if (c.body) req = req.send(c.body);
        const res = await req;
        expect(res.status, `Failed case: ${c.name}`).toBe(c.expected);
      }
    });
  });

  describe('2. Soft-deleted QUESTION is excluded everywhere and student completion stays accurate', () => {
    it('excludes hidden question from lists, take, submit, status, results, completion, publish, and insights', async () => {
      const { teacher, student, cls, q1, q2, publishedQuiz, draftQuiz } = seedFullGraph();
      const tAuth = `Bearer ${tokenFor(teacher)}`;
      const sAuth = `Bearer ${tokenFor(student)}`;

      // Create a second student who ONLY answered q1 (not q2)
      const studentPartial = db.makeStudent({ school_id: cls.school_id, full_name: 'Esi Partial' });
      db.enrollStudent(cls.id, studentPartial.id);
      const pAuth = `Bearer ${tokenFor(studentPartial)}`;
      db.makeSubmissionWithAnalysis({
        quiz_id: publishedQuiz.id,
        question_id: q1.id,
        student_id: studentPartial.id,
        mode: 'correct',
      });

      // Soft-delete q2 (Algebra)
      await db.client
        .from('questions')
        .update({ deleted_at: '2026-06-01T10:00:00Z' })
        .eq('id', q2.id);

      // Teacher question list excludes q2
      const qList = await request(app).get(`/questions/${cls.id}`).set('Authorization', tAuth);
      expect(qList.status).toBe(200);
      expect(qList.body.questions.map((q) => q.id)).toEqual([q1.id]);

      // Legacy student quiz questions endpoint excludes q2
      const legacyQ = await request(app).get(`/questions/${cls.id}/quiz`).set('Authorization', sAuth);
      expect(legacyQ.status).toBe(200);
      expect(legacyQ.body.questions.map((q) => q.id)).toEqual([q1.id]);

      // Teacher quiz detail & list count only active questions (1, not 2)
      const tQuizDetail = await request(app).get(`/quizzes/${publishedQuiz.id}`).set('Authorization', tAuth);
      expect(tQuizDetail.status).toBe(200);
      expect(tQuizDetail.body.quiz.questions.map((q) => q.id)).toEqual([q1.id]);

      const tQuizList = await request(app).get(`/quizzes?classId=${cls.id}`).set('Authorization', tAuth);
      expect(tQuizList.status).toBe(200);
      const pubRow = tQuizList.body.quizzes.find((q) => q.id === publishedQuiz.id);
      expect(pubRow.question_count).toBe(1);

      // Student quiz list: studentPartial answered only q1, and now q2 is hidden -> completed = true!
      const pQuizList = await request(app).get(`/quizzes?classId=${cls.id}`).set('Authorization', pAuth);
      expect(pQuizList.status).toBe(200);
      expect(pQuizList.body.quizzes[0]).toMatchObject({
        id: publishedQuiz.id,
        question_count: 1,
        submitted_count: 1,
        answered_count: 1,
        completed: true,
      });

      // Student take returns 409 because hiding q2 made studentPartial's single attempt complete
      const takeRes = await request(app).get(`/quizzes/${publishedQuiz.id}/take`).set('Authorization', pAuth);
      expect(takeRes.status).toBe(409);
      expect(takeRes.body.error).toBe('No attempts left.');

      // Student submit rejects answer for soft-deleted q2 with 404 (no partial processing)
      const submitDeletedQ = await request(app)
        .post('/submissions/quiz')
        .set('Authorization', pAuth)
        .send({ quiz_id: publishedQuiz.id, answers: [{ question_id: q2.id, answer_content: '3' }] });
      expect(submitDeletedQ.status).toBe(404);

      // Student status counts only active questions (total: 1, submitted: 1, done: 1, completed: true)
      const statusRes = await request(app).get(`/submissions/status/${publishedQuiz.id}`).set('Authorization', sAuth);
      expect(statusRes.status).toBe(200);
      expect(statusRes.body).toMatchObject({
        total: 1,
        submitted: 1,
        done: 1,
        pending: 0,
        completed: true,
      });

      // Student results exclude soft-deleted q2
      const resultsRes = await request(app).get(`/submissions/results/${publishedQuiz.id}`).set('Authorization', sAuth);
      expect(resultsRes.status).toBe(200);
      expect(resultsRes.body.results.map((r) => r.question_id)).toEqual([q1.id]);

      // Adding soft-deleted q2 to draftQuiz is rejected with 400
      const addDeletedQ = await request(app)
        .post(`/quizzes/${draftQuiz.id}/questions`)
        .set('Authorization', tAuth)
        .send({ question_id: q2.id });
      expect(addDeletedQ.status).toBe(400);

      // Insights exclude q2 (topic 'Algebra' disappears, question_count=1, accuracy=1.0, roster question_count=1)
      const [overviewRes, heatmapRes, rosterRes, studentRes, algebraTopicRes] = await Promise.all([
        request(app).get(`/insights/${cls.id}/overview`).set('Authorization', tAuth),
        request(app).get(`/insights/${cls.id}/heatmap`).set('Authorization', tAuth),
        request(app).get(`/insights/${cls.id}/roster`).set('Authorization', tAuth),
        request(app).get(`/insights/${cls.id}/students/${student.id}`).set('Authorization', tAuth),
        request(app).get(`/insights/${cls.id}/topic?key=algebra`).set('Authorization', tAuth),
      ]);
      expect(overviewRes.body.question_count).toBe(1);
      expect(overviewRes.body.total_analysed_answers).toBe(2); // student + studentPartial on q1
      expect(overviewRes.body.class_accuracy).toBe(1);
      expect(heatmapRes.body.topics.map((t) => t.key)).toEqual(['fractions']);
      expect(rosterRes.body.quizzes[0].question_count).toBe(1);
      expect(studentRes.body.answers.map((a) => a.question_id)).toEqual([q1.id]);
      expect(algebraTopicRes.status).toBe(404);

      // Draft quiz whose ONLY question (q1) is soft-deleted cannot be published
      await db.client
        .from('questions')
        .update({ deleted_at: '2026-06-01T10:05:00Z' })
        .eq('id', q1.id);
      const pubDraftRes = await request(app)
        .patch(`/quizzes/${draftQuiz.id}`)
        .set('Authorization', tAuth)
        .send({ status: 'published' });
      expect(pubDraftRes.status).toBe(400);
    });
  });

  describe('3. Soft-deleted QUIZ is invisible everywhere (404 by ID, excluded from lists and insights)', () => {
    it('hides soft-deleted quiz from all quiz, submission, and insights endpoints', async () => {
      const { teacher, student, cls, q1, publishedQuiz, draftQuiz } = seedFullGraph();
      const tAuth = `Bearer ${tokenFor(teacher)}`;
      const sAuth = `Bearer ${tokenFor(student)}`;

      await db.client
        .from('quizzes')
        .update({ deleted_at: '2026-06-01T11:00:00Z' })
        .eq('id', publishedQuiz.id);

      // Teacher & student quiz lists exclude publishedQuiz
      const tList = await request(app).get(`/quizzes?classId=${cls.id}`).set('Authorization', tAuth);
      expect(tList.body.quizzes.map((q) => q.id)).toEqual([draftQuiz.id]);

      const sList = await request(app).get(`/quizzes?classId=${cls.id}`).set('Authorization', sAuth);
      expect(sList.body.quizzes).toEqual([]);

      // Legacy student quiz questions endpoint returns [] when only published quiz is deleted
      const legacyQ = await request(app).get(`/questions/${cls.id}/quiz`).set('Authorization', sAuth);
      expect(legacyQ.body.questions).toEqual([]);

      // Table-driven 404 checks by quizId
      const quizIdCases = [
        { name: 'GET /quizzes/:id', method: 'get', path: `/quizzes/${publishedQuiz.id}`, auth: tAuth },
        { name: 'PATCH /quizzes/:id', method: 'patch', path: `/quizzes/${publishedQuiz.id}`, auth: tAuth, body: { title: 'X' } },
        { name: 'POST /quizzes/:id/questions', method: 'post', path: `/quizzes/${publishedQuiz.id}/questions`, auth: tAuth, body: { question_id: q1.id } },
        { name: 'DELETE /quizzes/:id/questions/:qId', method: 'delete', path: `/quizzes/${publishedQuiz.id}/questions/${q1.id}`, auth: tAuth },
        { name: 'GET /quizzes/:id/take', method: 'get', path: `/quizzes/${publishedQuiz.id}/take`, auth: sAuth },
        {
          name: 'POST /submissions/quiz',
          method: 'post',
          path: '/submissions/quiz',
          auth: sAuth,
          body: { quiz_id: publishedQuiz.id, answers: [{ question_id: q1.id, answer_content: '3/4' }] },
        },
        { name: 'GET /submissions/status/:quizId', method: 'get', path: `/submissions/status/${publishedQuiz.id}`, auth: sAuth },
        { name: 'GET /submissions/results/:quizId', method: 'get', path: `/submissions/results/${publishedQuiz.id}`, auth: sAuth },
        { name: 'GET /insights/:classId/overview?quizId=', method: 'get', path: `/insights/${cls.id}/overview?quizId=${publishedQuiz.id}`, auth: tAuth },
        { name: 'GET /insights/:classId/heatmap?quizId=', method: 'get', path: `/insights/${cls.id}/heatmap?quizId=${publishedQuiz.id}`, auth: tAuth },
        { name: 'GET /insights/:classId/dashboard?quizId=', method: 'get', path: `/insights/${cls.id}/dashboard?quizId=${publishedQuiz.id}`, auth: tAuth },
        { name: 'GET /insights/:classId/students/:studentId?quizId=', method: 'get', path: `/insights/${cls.id}/students/${student.id}?quizId=${publishedQuiz.id}`, auth: tAuth },
        { name: 'GET /insights/:classId/topic?key=fractions&quizId=', method: 'get', path: `/insights/${cls.id}/topic?key=fractions&quizId=${publishedQuiz.id}`, auth: tAuth },
        { name: 'GET /insights/:classId/report?quizId=', method: 'get', path: `/insights/${cls.id}/report?quizId=${publishedQuiz.id}`, auth: tAuth },
        { name: 'POST /insights/:classId/report?quizId=', method: 'post', path: `/insights/${cls.id}/report?quizId=${publishedQuiz.id}`, auth: tAuth },
      ];

      for (const c of quizIdCases) {
        let req = request(app)[c.method](c.path).set('Authorization', c.auth);
        if (c.body) req = req.send(c.body);
        const res = await req;
        expect(res.status, `Failed case: ${c.name}`).toBe(404);
      }

      // All-quizzes insights exclude submissions from the deleted quiz
      const [overviewRes, rosterRes] = await Promise.all([
        request(app).get(`/insights/${cls.id}/overview`).set('Authorization', tAuth),
        request(app).get(`/insights/${cls.id}/roster`).set('Authorization', tAuth),
      ]);
      expect(overviewRes.body.total_analysed_answers).toBe(0);
      expect(rosterRes.body.quizzes).toEqual([]);
    });
  });

  describe('4. Analysis worker skips deleted sources (status=failed, last_error=source_deleted, 0 AI calls)', () => {
    it.each(['question', 'quiz', 'class'])(
      'marks job failed with source_deleted and makes zero AI calls when %s is soft-deleted',
      async (deletedTarget) => {
        const { cls, q1, publishedQuiz, student } = seedFullGraph();
        const { submission } = db.makeSubmissionWithAnalysis({
          quiz_id: publishedQuiz.id,
          question_id: q1.id,
          student_id: db.makeStudent({ school_id: cls.school_id }).id,
          mode: 'pending',
        });

        await db.client.from('analysis_jobs').insert([
          {
            submission_id: submission.id,
            status: 'pending',
            attempts: 0,
            run_after: new Date(Date.now() - 1000).toISOString(),
          },
        ]);

        if (deletedTarget === 'question') {
          await db.client.from('questions').update({ deleted_at: '2026-06-01T12:00:00Z' }).eq('id', q1.id);
        } else if (deletedTarget === 'quiz') {
          await db.client.from('quizzes').update({ deleted_at: '2026-06-01T12:00:00Z' }).eq('id', publishedQuiz.id);
        } else {
          await db.client.from('classes').update({ deleted_at: '2026-06-01T12:00:00Z' }).eq('id', cls.id);
        }

        const analyseFn = vi.fn();
        const updateProfileFn = vi.fn();
        const worker = createAnalysisWorker({
          db: db.client,
          analyseFn,
          updateProfileFn,
          concurrency: 2,
          pollIntervalMs: 1000,
        });

        const result = await worker.pollOnce();
        expect(result.failed).toBe(1);
        expect(result.done).toBe(0);
        expect(analyseFn).not.toHaveBeenCalled();
        expect(updateProfileFn).not.toHaveBeenCalled();

        const { data: jobRow } = await db.client
          .from('analysis_jobs')
          .select('status, last_error, locked_at')
          .eq('submission_id', submission.id)
          .single();
        expect(jobRow).toEqual({
          status: 'failed',
          last_error: 'source_deleted',
          locked_at: null,
        });

        // No ai_analyses row written for the deleted-source submission
        const { data: anaRow } = await db.client
          .from('ai_analyses')
          .select('id')
          .eq('submission_id', submission.id)
          .maybeSingle();
        expect(anaRow).toBeNull();
        expect(student.id).toBeTruthy();
      }
    );
  });

  describe('5. Scripts ignore soft-deleted sources', () => {
    it('requeueFailedJobs excludes source_deleted jobs and jobs on deleted questions/quizzes/classes', async () => {
      const { cls, q1, q2, publishedQuiz } = seedFullGraph();
      const sActive = db.makeStudent({ school_id: cls.school_id });
      const sDeletedQ = db.makeStudent({ school_id: cls.school_id });

      const { submission: activeSub } = db.makeSubmissionWithAnalysis({
        quiz_id: publishedQuiz.id,
        question_id: q1.id,
        student_id: sActive.id,
        mode: 'pending',
      });
      const { submission: deletedQSub } = db.makeSubmissionWithAnalysis({
        quiz_id: publishedQuiz.id,
        question_id: q2.id,
        student_id: sDeletedQ.id,
        mode: 'pending',
      });

      await db.client.from('analysis_jobs').insert([
        { submission_id: activeSub.id, status: 'failed', attempts: 3, last_error: 'AI timeout' },
        { submission_id: deletedQSub.id, status: 'failed', attempts: 3, last_error: 'AI timeout' },
      ]);

      // Soft-delete q2
      await db.client.from('questions').update({ deleted_at: '2026-06-01T12:00:00Z' }).eq('id', q2.id);

      const silentLogger = { log: vi.fn(), error: vi.fn() };
      const res = await requeueFailedJobs({
        db: db.client,
        confirm: true,
        logger: silentLogger,
      });

      expect(res.ok).toBe(true);
      expect(res.requeued).toBe(1);

      const { data: activeJob } = await db.client
        .from('analysis_jobs')
        .select('status')
        .eq('submission_id', activeSub.id)
        .single();
      const { data: deletedQJob } = await db.client
        .from('analysis_jobs')
        .select('status')
        .eq('submission_id', deletedQSub.id)
        .single();

      expect(activeJob.status).toBe('pending');
      expect(deletedQJob.status).toBe('failed');

      // Soft-delete quiz -> --quiz returns 0 requeued
      await db.client.from('quizzes').update({ deleted_at: '2026-06-01T12:05:00Z' }).eq('id', publishedQuiz.id);
      const quizScopedRes = await requeueFailedJobs({
        db: db.client,
        confirm: true,
        quizId: publishedQuiz.id,
        logger: silentLogger,
      });
      expect(quizScopedRes.requeued).toBe(0);
    });

    it('flaggedConcepts ignores flagged analyses belonging to soft-deleted questions or classes', async () => {
      const { cls, q1, q2, publishedQuiz, student } = seedFullGraph();
      // Mark both existing analyses as concept_flagged
      await db.client
        .from('ai_analyses')
        .update({ concept_flagged: true, suggested_concept: 'Fraction LCM' })
        .in(
          'submission_id',
          (await db.client.from('submissions').select('id').eq('student_id', student.id)).data.map((s) => s.id)
        );

      // Soft-delete q2 -> only q1's flagged analysis should be counted
      await db.client.from('questions').update({ deleted_at: '2026-06-01T12:00:00Z' }).eq('id', q2.id);
      const silentLogger = { log: vi.fn(), error: vi.fn() };
      const res1 = await summarizeFlaggedConcepts({ db: db.client, logger: silentLogger });
      expect(res1.totalFlagged).toBe(1);
      expect(res1.bySubject.Mathematics).toEqual([{ suggested_concept: 'Fraction LCM', count: 1 }]);

      // Soft-delete class -> 0 flagged analyses counted
      await db.client.from('classes').update({ deleted_at: '2026-06-01T12:10:00Z' }).eq('id', cls.id);
      const res2 = await summarizeFlaggedConcepts({ db: db.client, logger: silentLogger });
      expect(res2.totalFlagged).toBe(0);
      expect(res2.bySubject).toEqual({});
      expect(q1.id && publishedQuiz.id && randomUUID()).toBeTruthy();
    });
  });
});
