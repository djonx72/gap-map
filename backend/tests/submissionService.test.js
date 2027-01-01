import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeDb } from './helpers/fakeDb.js';

describe('submissionService (async queue & status)', () => {
  let db;
  let processQuizSubmission;
  let getSubmissionStatus;
  let getStudentQuizResults;
  let mockUpdateStudentProfile;

  beforeEach(async () => {
    vi.resetModules();
    db = createFakeDb();
    mockUpdateStudentProfile = vi.fn().mockResolvedValue(undefined);

    vi.doMock('../lib/supabaseAdmin.js', () => ({
      default: db.client,
    }));
    vi.doMock('../services/studentProfileService.js', () => ({
      updateStudentProfile: mockUpdateStudentProfile,
    }));

    ({
      processQuizSubmission,
      getSubmissionStatus,
      getStudentQuizResults,
    } = await import('../services/submissionService.js'));
  });

  it('batches inserts, grades local MCQs/blanks immediately, queues non-local answers, skips analysed duplicates, and recovers legacy stuck submissions', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id, subject: 'Mathematics' });
    db.enrollStudent(cls.id, student.id);

    const qLocalMcq = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      type: 'mcq',
      topic: 'Fractions',
      options: ['1/4', '1/2', '3/4', '1'],
      correct_answer: '3/4',
    });
    const qShort = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      type: 'short',
      topic: 'Algebra',
      content: '2x = 6',
      correct_answer: '3',
    });
    const qAlreadyAnalysed = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      type: 'short',
      topic: 'Algebra',
    });
    const qLegacyStuck = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      type: 'short',
      topic: 'Geometry',
    });

    const quiz = db.makeQuiz({
      class_id: cls.id,
      status: 'published',
      question_ids: [qLocalMcq.id, qShort.id, qAlreadyAnalysed.id, qLegacyStuck.id],
    });

    // Existing analysed submission (should be skipped)
    db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: qAlreadyAnalysed.id,
      student_id: student.id,
      mode: 'correct',
    });

    // Legacy stuck submission: has submission row, NO ai_analyses row, NO analysis_jobs row
    const { submission: legacySub } = db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: qLegacyStuck.id,
      student_id: student.id,
      mode: 'pending',
    });

    const { afterResponse, ...summary } = await processQuizSubmission(student.id, quiz.id, [
      { question_id: qLocalMcq.id, answer_content: '3/4' },
      { question_id: qLocalMcq.id, answer_content: 'duplicate in same request' },
      { question_id: qShort.id, answer_content: 'x = 3' },
      { question_id: qAlreadyAnalysed.id, answer_content: 'ignored' },
      { question_id: qLegacyStuck.id, answer_content: 'ignored' },
    ]);

    expect(summary).toEqual({
      quiz_id: quiz.id,
      total: 5,
      pending: 2, // qShort (new pending) + qLegacyStuck (recovered pending)
    });
    expect(typeof afterResponse).toBe('function');

    // Total submissions: 2 pre-existing + 2 new = 4
    expect(db.getTable('submissions')).toHaveLength(4);

    // Jobs: 1 done (qLocalMcq) + 2 pending (qShort, qLegacyStuck)
    const jobs = db.getTable('analysis_jobs');
    expect(jobs).toHaveLength(3);
    expect(jobs.filter((j) => j.status === 'done')).toHaveLength(1);
    expect(jobs.filter((j) => j.status === 'pending')).toHaveLength(2);
    expect(jobs.some((j) => j.submission_id === legacySub.id && j.status === 'pending')).toBe(true);

    // Student profile updates are deferred until afterResponse runs
    expect(mockUpdateStudentProfile).not.toHaveBeenCalled();

    await afterResponse();
    expect(mockUpdateStudentProfile).toHaveBeenCalledTimes(1);
    expect(mockUpdateStudentProfile).toHaveBeenCalledWith(student.id, 'Mathematics', 'Fractions', true, null);
  });

  it('makes DB work independent of quiz size: 20-question quiz <= 12 DB calls and within +2 of a 5-question quiz', async () => {
    const buildQuiz = (count) => {
      const school = db.makeSchool();
      const teacher = db.makeTeacher({ school_id: school.id });
      const student = db.makeStudent({ school_id: school.id });
      const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id, subject: 'Mathematics' });
      db.enrollStudent(cls.id, student.id);

      const questions = Array.from({ length: count }, (_, idx) =>
        db.makeQuestion({
          class_id: cls.id,
          teacher_id: teacher.id,
          type: 'mcq',
          topic: `Topic ${idx + 1}`,
          options: ['A', 'B', 'C', 'D'],
          correct_answer: 'A',
        })
      );
      const quiz = db.makeQuiz({
        class_id: cls.id,
        status: 'published',
        question_ids: questions.map((q) => q.id),
      });
      const answers = questions.map((q) => ({ question_id: q.id, answer_content: 'A' }));
      return { student, quiz, answers };
    };

    const q5 = buildQuiz(5);
    db.resetCallCount();
    const res5 = await processQuizSubmission(q5.student.id, q5.quiz.id, q5.answers);
    const calls5 = db.getCallCount();

    const q20 = buildQuiz(20);
    db.resetCallCount();
    const res20 = await processQuizSubmission(q20.student.id, q20.quiz.id, q20.answers);
    const calls20 = db.getCallCount();

    expect(res5.pending).toBe(0);
    expect(res20.pending).toBe(0);
    expect(calls20).toBeLessThanOrEqual(12);
    expect(calls20).toBeLessThanOrEqual(calls5 + 2);
    expect(mockUpdateStudentProfile).not.toHaveBeenCalled();

    // Verify deferred profile updates still run when afterResponse is awaited
    await res20.afterResponse();
    expect(mockUpdateStudentProfile).toHaveBeenCalledTimes(20);
  });

  it('sends 202 even when deferred student_profiles updates fail and logs counts without answer text', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id, subject: 'Mathematics' });
    db.enrollStudent(cls.id, student.id);

    const q1 = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      type: 'mcq',
      topic: 'Fractions',
      options: ['1/2', '3/4'],
      correct_answer: '3/4',
    });
    const quiz = db.makeQuiz({ class_id: cls.id, status: 'published', question_ids: [q1.id] });

    mockUpdateStudentProfile.mockRejectedValueOnce(new Error('DB connection dropped'));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { submitQuiz } = await import('../controllers/submissionController.js');
    const req = {
      user: { id: student.id },
      body: {
        quiz_id: quiz.id,
        answers: [{ question_id: q1.id, answer_content: '3/4' }],
      },
    };
    let sentStatus = null;
    let sentBody = null;
    const res = {
      status(code) {
        sentStatus = code;
        return this;
      },
      json(body) {
        sentBody = body;
        return this;
      },
    };
    const next = vi.fn();

    await submitQuiz(req, res, next);
    // Allow deferred afterResponse microtask to settle
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(next).not.toHaveBeenCalled();
    expect(sentStatus).toBe(202);
    expect(sentBody).toEqual({ quiz_id: quiz.id, total: 1, pending: 0 });
    expect(mockUpdateStudentProfile).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalled();
    const logged = errorSpy.mock.calls.map((c) => c.join(' ')).join('\n');
    expect(logged).toContain('1/1');
    expect(logged).not.toContain('3/4');

    errorSpy.mockRestore();
  });

  it('getSubmissionStatus and getStudentQuizResults reflect pending, done, and failed jobs accurately', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    db.enrollStudent(cls.id, student.id);

    const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id });
    const q2 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id });
    const quiz = db.makeQuiz({ class_id: cls.id, status: 'published', question_ids: [q1.id, q2.id] });

    const { submission: s1 } = db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: q1.id,
      student_id: student.id,
      mode: 'correct',
    });
    db.makeAnalysisJob({ submission_id: s1.id, status: 'done' });

    const { submission: s2 } = db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: q2.id,
      student_id: student.id,
      mode: 'pending',
    });
    db.makeAnalysisJob({ submission_id: s2.id, status: 'pending', created_at: new Date().toISOString() });

    const status = await getSubmissionStatus(quiz.id, student.id);
    expect(status).toEqual({
      attempt_number: 1,
      attempts_used: 1,
      max_attempts: 1,
      can_retake: false,
      total: 2,
      submitted: 2,
      done: 1,
      failed: 0,
      pending: 1,
      completed: false,
      delayed: false,
    });

    const results = await getStudentQuizResults(quiz.id, student.id);
    expect(results).toHaveLength(2);
    expect(results[0].status).toBe('done');
    expect(results[0].analysis_available).toBe(true);
    expect(results[1].status).toBe('pending');
    expect(results[1].analysis_available).toBe(false);
    expect(results[1].is_correct).toBeNull();
  });
});
