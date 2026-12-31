import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestApp } from './helpers/buildTestApp.js';
import { AiBusyError } from '../ai/guard/aiErrors.js';
import { DIAG_SESSIONS_PER_DAY } from '../config/engineConstants.js';

describe('diagnostics API & evidence adapter', () => {
  let app, db, tokenFor, aiMock;

  beforeEach(async () => {
    ({ app, db, tokenFor, aiMock } = await buildTestApp());
  });

  async function seedGraph({ followups_enabled = true, suffix = '' } = {}) {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const otherStudent = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id, subject: 'Mathematics' });
    db.enrollStudent(cls.id, student.id);
    db.enrollStudent(cls.id, otherStudent.id);

    const origin = db.makeConcept({ name: `Adding fractions${suffix}`, subject: 'Mathematics' });
    const pre1 = db.makeConcept({ name: `Equivalent fractions${suffix}`, subject: 'Mathematics' });
    const pre2 = db.makeConcept({ name: `Multiplication facts${suffix}`, subject: 'Mathematics' });
    db.addConceptPrerequisite(origin.id, pre1.id);
    db.addConceptPrerequisite(pre1.id, pre2.id);

    const q = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, concept_id: origin.id });
    const quiz = db.makeQuiz({
      class_id: cls.id,
      status: 'published',
      question_ids: [q.id],
      followups_enabled,
    });
    db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: q.id,
      student_id: student.id,
      attempt_number: 1,
      mode: 'incorrect',
    });

    await db.client.from('concept_items').insert([
      {
        concept_id: pre1.id,
        type: 'mcq',
        difficulty: 'easy',
        content: 'Which equals 1/2?',
        options: ['1/4', '2/4', '3/4', '1'],
        correct_answer: '2/4',
        accepted_answers: ['2/4'],
        explanation: 'Multiply top and bottom by 2.',
        hint: 'Double both numbers.',
        status: 'active',
        verified: true,
      },
      {
        concept_id: pre2.id,
        type: 'short',
        difficulty: 'easy',
        content: 'What is 3 × 4?',
        options: null,
        correct_answer: '12',
        accepted_answers: ['12'],
        explanation: '3 groups of 4 is 12.',
        hint: 'Count by 4 three times.',
        status: 'active',
        verified: true,
      },
    ]);

    return { school, teacher, student, otherStudent, cls, quiz, origin, pre1, pre2 };
  }

  it('runs full happy path to found_prerequisite, stays student-safe, supports resume & idempotency, and adds insights diagnostics[]', async () => {
    const x = await seedGraph();

    // Available origins
    const avail = await request(app)
      .get(`/diagnostics/available?quizId=${x.quiz.id}`)
      .set('Authorization', `Bearer ${tokenFor(x.student)}`);
    expect(avail.status).toBe(200);
    expect(avail.body.followups_enabled).toBe(true);
    expect(avail.body.origins).toHaveLength(1);
    expect(avail.body.origins[0].concept_id).toBe(x.origin.id);
    expect(avail.body.origins[0].session_status).toBe('none');

    // Start
    const start = await request(app)
      .post('/diagnostics/start')
      .set('Authorization', `Bearer ${tokenFor(x.student)}`)
      .send({ quiz_id: x.quiz.id, concept_id: x.origin.id });
    expect(start.status).toBe(200);
    expect(start.body.status).toBe('active');
    expect(start.body.step.concept_id).toBe(x.pre1.id);
    // No key/explanation/hint leaked mid-session
    expect(start.body.step.question).not.toHaveProperty('correct_answer');
    expect(start.body.step.question).not.toHaveProperty('accepted_answers');
    expect(start.body.step.question).not.toHaveProperty('explanation');
    expect(start.body.step.question).not.toHaveProperty('hint');

    const sessionId = start.body.session_id;

    // Duplicate start resumes the same session
    const resumeStart = await request(app)
      .post('/diagnostics/start')
      .set('Authorization', `Bearer ${tokenFor(x.student)}`)
      .send({ quiz_id: x.quiz.id, concept_id: x.origin.id });
    expect(resumeStart.body.session_id).toBe(sessionId);

    // Other student gets uniform 404 on GET and POST answer
    const otherGet = await request(app)
      .get(`/diagnostics/${sessionId}`)
      .set('Authorization', `Bearer ${tokenFor(x.otherStudent)}`);
    const otherAns = await request(app)
      .post(`/diagnostics/${sessionId}/answer`)
      .set('Authorization', `Bearer ${tokenFor(x.otherStudent)}`)
      .send({ step_order: 1, answer: '1/4' });
    expect(otherGet.status).toBe(404);
    expect(otherAns.status).toBe(404);

    // Wrong step_order -> 409
    const badOrder = await request(app)
      .post(`/diagnostics/${sessionId}/answer`)
      .set('Authorization', `Bearer ${tokenFor(x.student)}`)
      .send({ step_order: 2, answer: '12' });
    expect(badOrder.status).toBe(409);

    // Answer step 1 incorrectly -> expands to pre2
    const a1 = await request(app)
      .post(`/diagnostics/${sessionId}/answer`)
      .set('Authorization', `Bearer ${tokenFor(x.student)}`)
      .send({ step_order: 1, answer: '1/4' });
    expect(a1.status).toBe(200);
    expect(a1.body.step_result).toEqual({ step_order: 1, verdict: 'incorrect' });
    expect(a1.body.status).toBe('active');
    expect(a1.body.step.concept_id).toBe(x.pre2.id);

    // Idempotent repeat on step 1 returns stored verdict
    const a1Dup = await request(app)
      .post(`/diagnostics/${sessionId}/answer`)
      .set('Authorization', `Bearer ${tokenFor(x.student)}`)
      .send({ step_order: 1, answer: '2/4' });
    expect(a1Dup.status).toBe(200);
    expect(a1Dup.body.step_result).toEqual({ step_order: 1, verdict: 'incorrect' });

    // Answer step 2 incorrectly -> concludes at pre2 (deepest failed)
    aiMock.generateJsonImpl = async () => JSON.stringify({ verdict: 'incorrect' });
    const a2 = await request(app)
      .post(`/diagnostics/${sessionId}/answer`)
      .set('Authorization', `Bearer ${tokenFor(x.student)}`)
      .send({ step_order: 2, answer: '10' });
    expect(a2.status).toBe(200);
    expect(a2.body.status).toBe('finished');
    expect(a2.body.conclusion.status).toBe('found_prerequisite');
    expect(a2.body.conclusion.threshold_concept_id).toBe(x.pre2.id);
    expect(a2.body.conclusion.threshold_concept_name).toBe('Multiplication facts');
    expect(a2.body.conclusion).not.toHaveProperty('score');

    // Additive teacher insights field
    const detail = await request(app)
      .get(`/insights/${x.cls.id}/students/${x.student.id}`)
      .set('Authorization', `Bearer ${tokenFor(x.teacher)}`);
    expect(detail.status).toBe(200);
    expect(detail.body.diagnostics).toHaveLength(1);
    expect(detail.body.diagnostics[0]).toMatchObject({
      id: sessionId,
      quiz_id: x.quiz.id,
      origin_concept: 'Adding fractions',
      threshold_concept: 'Multiplication facts',
      status: 'found_prerequisite',
    });
    expect(detail.body.diagnostics[0].path).toEqual([
      { concept: 'Equivalent fractions', verdict: 'incorrect' },
      { concept: 'Multiplication facts', verdict: 'incorrect' },
    ]);
  });

  it('respects followups_enabled=false, soft-deleted quizzes, daily cap, and AiBusy 503', async () => {
    const disabled = await seedGraph({ followups_enabled: false });
    const availDisabled = await request(app)
      .get(`/diagnostics/available?quizId=${disabled.quiz.id}`)
      .set('Authorization', `Bearer ${tokenFor(disabled.student)}`);
    expect(availDisabled.status).toBe(200);
    expect(availDisabled.body.followups_enabled).toBe(false);
    expect(availDisabled.body.origins).toEqual([]);

    const startDisabled = await request(app)
      .post('/diagnostics/start')
      .set('Authorization', `Bearer ${tokenFor(disabled.student)}`)
      .send({ quiz_id: disabled.quiz.id, concept_id: disabled.origin.id });
    expect(startDisabled.status).toBe(400);

    // Soft-deleted quiz -> 404
    await db.client.from('quizzes').update({ deleted_at: new Date().toISOString() }).eq('id', disabled.quiz.id);
    const deletedRes = await request(app)
      .get(`/diagnostics/available?quizId=${disabled.quiz.id}`)
      .set('Authorization', `Bearer ${tokenFor(disabled.student)}`);
    expect(deletedRes.status).toBe(404);

    // Daily cap -> 429
    const x = await seedGraph({ suffix: ' cap' });
    for (let i = 0; i < DIAG_SESSIONS_PER_DAY; i++) {
      const dummyQuiz = db.makeQuiz({ class_id: x.cls.id, status: 'published', question_ids: [] });
      await db.client.from('diagnostic_sessions').insert([{
        student_id: x.student.id,
        quiz_id: dummyQuiz.id,
        attempt_number: 1,
        origin_concept_id: x.origin.id,
        status: 'finished',
        state: {},
        created_at: new Date().toISOString(),
      }]);
    }
    const capped = await request(app)
      .post('/diagnostics/start')
      .set('Authorization', `Bearer ${tokenFor(x.student)}`)
      .send({ quiz_id: x.quiz.id, concept_id: x.origin.id });
    expect(capped.status).toBe(429);

    // AiBusy -> 503 when pool needs generation
    const y = await seedGraph({ suffix: ' busy' });
    await db.client.from('concept_items').delete().eq('concept_id', y.pre1.id);
    aiMock.generateQuestionsImpl = async () => {
      throw new AiBusyError();
    };
    const busy = await request(app)
      .post('/diagnostics/start')
      .set('Authorization', `Bearer ${tokenFor(y.student)}`)
      .send({ quiz_id: y.quiz.id, concept_id: y.origin.id });
    expect(busy.status).toBe(503);
  });

  it('evidence adapter loads graded diagnostic steps and skips ungraded ones', async () => {
    const x = await seedGraph();
    const { data: session } = await db.client
      .from('diagnostic_sessions')
      .insert([{
        student_id: x.student.id,
        quiz_id: x.quiz.id,
        attempt_number: 1,
        origin_concept_id: x.origin.id,
        status: 'finished',
        state: {},
      }])
      .select('*')
      .single();

    await db.client.from('diagnostic_steps').insert([
      {
        session_id: session.id,
        step_order: 1,
        concept_id: x.pre1.id,
        question: {},
        student_answer: '2/4',
        verdict: 'correct',
        answered_at: '2025-01-01T10:00:00Z',
      },
      {
        session_id: session.id,
        step_order: 2,
        concept_id: x.pre2.id,
        question: {},
        student_answer: '?',
        verdict: 'ungraded',
        answered_at: '2025-01-01T10:01:00Z',
      },
    ]);

    const { loadDiagnosticEvents } = await import('../services/evidence/diagnosticEvidence.js');
    const events = await loadDiagnosticEvents({ studentIds: [x.student.id], classId: x.cls.id });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      student_id: x.student.id,
      concept_id: x.pre1.id,
      source: 'diagnostic',
      session_id: session.id,
      correct: true,
      assisted: false,
    });
  });
});
