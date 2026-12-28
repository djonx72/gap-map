import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { buildTestApp } from './helpers/buildTestApp.js';
import {
  NEEDS_ATTENTION_MIN_ANSWERS,
  buildOverview,
  buildRoster,
  computeNeedsAttention,
  prepareReportCandidates,
} from '../services/insightsCalculations.js';

describe('Insights routes (/insights)', () => {
  let app;
  let db;
  let tokenFor;
  let aiMock;

  beforeEach(async () => {
    ({ app, db, tokenFor, aiMock } = await buildTestApp());
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function seedInsightsScenario() {
    const school = db.makeSchool();
    const teacherA = db.makeTeacher({ school_id: school.id, full_name: 'Teacher A' });
    const teacherB = db.makeTeacher({ school_id: school.id, full_name: 'Teacher B' });
    const student1 = db.makeStudent({ school_id: school.id, full_name: 'Ama Mensah' });
    const student2 = db.makeStudent({ school_id: school.id, full_name: 'Kofi Owusu' });
    const otherStudent = db.makeStudent({ school_id: school.id, full_name: 'Yao Other' });

    const classA = db.makeClass({
      teacher_id: teacherA.id,
      school_id: school.id,
      name: 'JHS 2A Maths',
      subject: 'Mathematics',
    });
    const classB = db.makeClass({
      teacher_id: teacherB.id,
      school_id: school.id,
      name: 'JHS 2B Maths',
      subject: 'Mathematics',
    });

    db.enrollStudent(classA.id, student1.id);
    db.enrollStudent(classA.id, student2.id);
    db.enrollStudent(classB.id, otherStudent.id);

    const q1 = db.makeQuestion({ class_id: classA.id, teacher_id: teacherA.id, topic: 'Fractions', content: 'Q1' });
    const q2 = db.makeQuestion({ class_id: classA.id, teacher_id: teacherA.id, topic: 'Fractions', content: 'Q2' });
    const q3 = db.makeQuestion({ class_id: classA.id, teacher_id: teacherA.id, topic: 'Fractions', content: 'Q3' });
    const q4 = db.makeQuestion({ class_id: classA.id, teacher_id: teacherA.id, topic: 'Algebra', content: 'Q4' });

    // student1: 1 correct, 1 incorrect, 1 blank (usable, counts as incorrect), 1 fallback (excluded + pending)
    db.makeSubmissionWithAnalysis({ question_id: q1.id, student_id: student1.id, mode: 'correct' });
    db.makeSubmissionWithAnalysis({ question_id: q2.id, student_id: student1.id, mode: 'incorrect' });
    db.makeSubmissionWithAnalysis({ question_id: q3.id, student_id: student1.id, mode: 'blank' });
    db.makeSubmissionWithAnalysis({ question_id: q4.id, student_id: student1.id, mode: 'fallback' });

    // student2: 1 correct, 2 incorrect (brings usable total to 6, Fractions attempts to 5 -> report eligible)
    db.makeSubmissionWithAnalysis({ question_id: q1.id, student_id: student2.id, mode: 'correct' });
    db.makeSubmissionWithAnalysis({ question_id: q2.id, student_id: student2.id, mode: 'incorrect' });
    db.makeSubmissionWithAnalysis({ question_id: q4.id, student_id: student2.id, mode: 'incorrect' });

    return { teacherA, teacherB, student1, student2, otherStudent, classA, classB, q1, q2, q3, q4 };
  }

  it('enforces 401, 400, 403 (student), and 403 (non-owning teacher) on every /insights endpoint', async () => {
    const { teacherA, teacherB, student1, classA } = seedInsightsScenario();

    const endpoints = [
      { method: 'get', path: `/insights/${classA.id}/roster`, badPath: '/insights/not-a-uuid/roster' },
      { method: 'get', path: `/insights/${classA.id}/dashboard`, badPath: '/insights/not-a-uuid/dashboard' },
      { method: 'get', path: `/insights/${classA.id}/overview`, badPath: '/insights/not-a-uuid/overview' },
      { method: 'get', path: `/insights/${classA.id}/heatmap`, badPath: '/insights/not-a-uuid/heatmap' },
      {
        method: 'get',
        path: `/insights/${classA.id}/students/${student1.id}`,
        badPath: '/insights/not-a-uuid/students/not-a-uuid',
      },
      {
        method: 'get',
        path: `/insights/${classA.id}/topic?key=fractions`,
        badPath: '/insights/not-a-uuid/topic?key=fractions',
      },
      { method: 'post', path: `/insights/${classA.id}/report`, badPath: '/insights/not-a-uuid/report' },
    ];

    for (const ep of endpoints) {
      // 401 unauthenticated
      const unauth = await request(app)[ep.method](ep.path);
      expect(unauth.status, `401 for ${ep.path}`).toBe(401);

      // 400 invalid UUID
      const badId = await request(app)[ep.method](ep.badPath)
        .set('Authorization', `Bearer ${tokenFor(teacherA)}`);
      expect(badId.status, `400 for ${ep.badPath}`).toBe(400);

      // 403 student
      const asStudent = await request(app)[ep.method](ep.path)
        .set('Authorization', `Bearer ${tokenFor(student1)}`);
      expect(asStudent.status, `403 student for ${ep.path}`).toBe(403);

      // 403 non-owning teacher
      const asOtherTeacher = await request(app)[ep.method](ep.path)
        .set('Authorization', `Bearer ${tokenFor(teacherB)}`);
      expect(asOtherTeacher.status, `403 non-owner for ${ep.path}`).toBe(403);
    }
  });

  it('returns byte-identical 404 for unknown student ID and other-class student ID', async () => {
    const { teacherA, otherStudent, classA } = seedInsightsScenario();
    const auth = `Bearer ${tokenFor(teacherA)}`;

    const unknownRes = await request(app)
      .get(`/insights/${classA.id}/students/${randomUUID()}`)
      .set('Authorization', auth);

    const otherClassRes = await request(app)
      .get(`/insights/${classA.id}/students/${otherStudent.id}`)
      .set('Authorization', auth);

    expect(unknownRes.status).toBe(404);
    expect(otherClassRes.status).toBe(404);
    expect(unknownRes.text).toBe(otherClassRes.text);
  });

  it('happy paths across all /insights endpoints exclude fallback from accuracy and count it as pending', async () => {
    const { teacherA, student1, classA } = seedInsightsScenario();
    const auth = `Bearer ${tokenFor(teacherA)}`;

    // 1. Overview: 6 usable answers (2 correct, 4 incorrect incl. 1 blank) -> accuracy = 2/6; 1 fallback -> pending = 1
    const overviewRes = await request(app)
      .get(`/insights/${classA.id}/overview`)
      .set('Authorization', auth);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.total_analysed_answers).toBe(6);
    expect(overviewRes.body.pending_analysis_count).toBe(1);
    expect(overviewRes.body.class_accuracy).toBeCloseTo(2 / 6, 4);

    // 2. Heatmap
    const heatmapRes = await request(app)
      .get(`/insights/${classA.id}/heatmap`)
      .set('Authorization', auth);
    expect(heatmapRes.status).toBe(200);
    expect(heatmapRes.body.pending_analysis_count).toBe(1);
    const student1Row = heatmapRes.body.students.find((s) => s.id === student1.id);
    // student1's only Algebra answer was a fallback -> 0 usable attempts, accuracy null
    expect(student1Row.cells.algebra.attempts).toBe(0);
    expect(student1Row.cells.algebra.accuracy).toBeNull();
    // student1's Fractions: 1 correct, 1 incorrect, 1 blank -> 3 attempts, 1 correct
    expect(student1Row.cells.fractions.attempts).toBe(3);
    expect(student1Row.cells.fractions.correct).toBe(1);

    // 3. Dashboard (combined overview + heatmap)
    const dashboardRes = await request(app)
      .get(`/insights/${classA.id}/dashboard`)
      .set('Authorization', auth);
    expect(dashboardRes.status).toBe(200);
    expect(dashboardRes.body.overview.pending_analysis_count).toBe(1);
    expect(dashboardRes.body.heatmap.pending_analysis_count).toBe(1);

    // 4. Student drill-down
    const studentRes = await request(app)
      .get(`/insights/${classA.id}/students/${student1.id}`)
      .set('Authorization', auth);
    expect(studentRes.status).toBe(200);
    expect(studentRes.body.summary.answered_count).toBe(4);
    expect(studentRes.body.summary.analysed_count).toBe(3);
    expect(studentRes.body.summary.answered_count - studentRes.body.summary.analysed_count).toBe(1);
    expect(studentRes.body.summary.accuracy).toBeCloseTo(1 / 3, 4);
    const fallbackAnswer = studentRes.body.answers.find((a) => a.analysed === false);
    expect(fallbackAnswer).toBeDefined();
    expect(fallbackAnswer.is_correct).toBeNull();

    // 5. Topic drill-down (Fractions: 5 usable answers, 2 correct -> 0.4; blank excluded from common_gaps)
    const topicRes = await request(app)
      .get(`/insights/${classA.id}/topic?key=fractions`)
      .set('Authorization', auth);
    expect(topicRes.status).toBe(200);
    expect(topicRes.body.summary.attempts).toBe(5);
    expect(topicRes.body.summary.accuracy).toBeCloseTo(2 / 5, 4);
    expect(topicRes.body.common_gaps.some((g) => g.root_gap === 'No answer submitted')).toBe(false);

    // 6. Report generation (AI mocked)
    aiMock.setResponse(
      JSON.stringify({
        gaps: [
          {
            topic: 'Fractions',
            summary: 'Students struggle to find common denominators when adding fractions.',
            suggested_action: 'Run a 10-minute warm-up on LCM before fraction addition.',
          },
        ],
      })
    );

    const reportRes = await request(app)
      .post(`/insights/${classA.id}/report`)
      .set('Authorization', auth);
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.ai_generated).toBe(true);
    expect(reportRes.body.gaps.length).toBeGreaterThanOrEqual(1);
    expect(reportRes.body.gaps[0].topic).toBe('Fractions');
    expect(aiMock.callCount).toBe(1);
  });

  it('POST /insights/:classId/retry-analysis requeues failed jobs for that class only and enforces teacher ownership', async () => {
    const school = db.makeSchool();
    const teacherA = db.makeTeacher({ school_id: school.id, full_name: 'Teacher A' });
    const teacherB = db.makeTeacher({ school_id: school.id, full_name: 'Teacher B' });
    const student = db.makeStudent({ school_id: school.id, full_name: 'Student One' });

    const classA = db.makeClass({ teacher_id: teacherA.id, school_id: school.id, name: 'Class A' });
    const classB = db.makeClass({ teacher_id: teacherB.id, school_id: school.id, name: 'Class B' });
    db.enrollStudent(classA.id, student.id);
    db.enrollStudent(classB.id, student.id);

    const qA1 = db.makeQuestion({ class_id: classA.id, teacher_id: teacherA.id, topic: 'Fractions', type: 'short' });
    const qA2 = db.makeQuestion({ class_id: classA.id, teacher_id: teacherA.id, topic: 'Fractions', type: 'short' });
    const qB1 = db.makeQuestion({ class_id: classB.id, teacher_id: teacherB.id, topic: 'Algebra', type: 'short' });

    const subA1 = db.makeSubmissionWithAnalysis({ question_id: qA1.id, student_id: student.id, mode: 'pending' }).submission;
    const subA2 = db.makeSubmissionWithAnalysis({ question_id: qA2.id, student_id: student.id, mode: 'correct' }).submission;
    const subB1 = db.makeSubmissionWithAnalysis({ question_id: qB1.id, student_id: student.id, mode: 'pending' }).submission;

    const failedJobA = db.makeAnalysisJob({ submission_id: subA1.id, status: 'failed', attempts: 3, last_error: 'rate_limited' });
    const doneJobA = db.makeAnalysisJob({ submission_id: subA2.id, status: 'done', attempts: 1 });
    const failedJobB = db.makeAnalysisJob({ submission_id: subB1.id, status: 'failed', attempts: 3, last_error: 'rate_limited' });

    // Student gets 403
    const studentRes = await request(app)
      .post(`/insights/${classA.id}/retry-analysis`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(studentRes.status).toBe(403);

    // Other teacher gets 403
    const otherTeacherRes = await request(app)
      .post(`/insights/${classA.id}/retry-analysis`)
      .set('Authorization', `Bearer ${tokenFor(teacherB)}`);
    expect(otherTeacherRes.status).toBe(403);

    // Owning teacher requeues only classA's failed job
    const okRes = await request(app)
      .post(`/insights/${classA.id}/retry-analysis`)
      .set('Authorization', `Bearer ${tokenFor(teacherA)}`);
    expect(okRes.status).toBe(200);
    expect(okRes.body).toEqual({ requeued: 1 });

    const byId = new Map(db.getTable('analysis_jobs').map((j) => [j.id, j]));
    expect(byId.get(failedJobA.id).status).toBe('pending');
    expect(byId.get(failedJobA.id).attempts).toBe(0);
    expect(byId.get(failedJobA.id).last_error).toBeNull();
    expect(byId.get(doneJobA.id).status).toBe('done');
    expect(byId.get(failedJobB.id).status).toBe('failed');
  });

  it('supports quizId filter (scoped counts, rejects draft/other-class/unknown with 404) and validates invalid params with 400', async () => {
    const school = db.makeSchool();
    const teacherA = db.makeTeacher({ school_id: school.id });
    const teacherB = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id, full_name: 'Ama Mensah' });

    const classA = db.makeClass({ teacher_id: teacherA.id, school_id: school.id, subject: 'Mathematics' });
    const classB = db.makeClass({ teacher_id: teacherB.id, school_id: school.id, subject: 'Mathematics' });
    db.enrollStudent(classA.id, student.id);

    const q1 = db.makeQuestion({ class_id: classA.id, teacher_id: teacherA.id, topic: 'Fractions', content: 'Q1' });
    const q2 = db.makeQuestion({ class_id: classA.id, teacher_id: teacherA.id, topic: 'Algebra', content: 'Q2' });
    const qOther = db.makeQuestion({ class_id: classB.id, teacher_id: teacherB.id, topic: 'Geometry', content: 'Q3' });

    const quiz1 = db.makeQuiz({ class_id: classA.id, title: 'Quiz 1', status: 'published', question_ids: [q1.id] });
    const quiz2 = db.makeQuiz({ class_id: classA.id, title: 'Quiz 2', status: 'closed', question_ids: [q2.id] });
    const draftQuiz = db.makeQuiz({ class_id: classA.id, title: 'Draft Quiz', status: 'draft', question_ids: [q1.id] });
    const otherClassQuiz = db.makeQuiz({ class_id: classB.id, title: 'Other Class', status: 'published', question_ids: [qOther.id] });

    db.makeSubmissionWithAnalysis({ quiz_id: quiz1.id, question_id: q1.id, student_id: student.id, mode: 'correct' });
    db.makeSubmissionWithAnalysis({ quiz_id: quiz2.id, question_id: q2.id, student_id: student.id, mode: 'incorrect' });

    const auth = `Bearer ${tokenFor(teacherA)}`;

    // Invalid query params -> 400
    expect((await request(app).get(`/insights/${classA.id}/overview?quizId=not-a-uuid`).set('Authorization', auth)).status).toBe(400);
    expect((await request(app).get(`/insights/${classA.id}/heatmap?groupBy=invalid`).set('Authorization', auth)).status).toBe(400);
    expect((await request(app).get(`/insights/${classA.id}/topic?key=not-a-uuid&groupBy=concept`).set('Authorization', auth)).status).toBe(400);
    expect((await request(app).post(`/insights/${classA.id}/report?groupBy=bogus`).set('Authorization', auth)).status).toBe(400);

    // Draft, other-class, and unknown quizId -> 404 'Quiz not found.'
    for (const badQuizId of [draftQuiz.id, otherClassQuiz.id, randomUUID()]) {
      const res = await request(app)
        .get(`/insights/${classA.id}/overview?quizId=${badQuizId}`)
        .set('Authorization', auth);
      expect(res.status).toBe(404);
      expect(res.body.error).toBe('Quiz not found.');
    }

    // Scoped to quiz1 (published): only q1 (1 question, 1 correct -> accuracy 1.0)
    const ov1 = await request(app)
      .get(`/insights/${classA.id}/overview?quizId=${quiz1.id}`)
      .set('Authorization', auth);
    expect(ov1.status).toBe(200);
    expect(ov1.body.question_count).toBe(1);
    expect(ov1.body.total_analysed_answers).toBe(1);
    expect(ov1.body.class_accuracy).toBe(1);

    // Scoped to quiz2 (closed): only q2 (1 question, 1 incorrect -> accuracy 0.0)
    const hm2 = await request(app)
      .get(`/insights/${classA.id}/heatmap?quizId=${quiz2.id}`)
      .set('Authorization', auth);
    expect(hm2.status).toBe(200);
    expect(hm2.body.topics.map((t) => t.key)).toEqual(['algebra']);
    expect(hm2.body.students[0].cells.algebra).toEqual({
      attempts: 1,
      correct: 0,
      pending: 0,
      accuracy: 0,
      level: 'critical',
    });

    // Students still get 403 even with quizId and groupBy params
    const studentRes = await request(app)
      .get(`/insights/${classA.id}/heatmap?quizId=${quiz1.id}&groupBy=concept`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);
    expect(studentRes.status).toBe(403);
  });

  it('groupBy=concept attributes wrong->diagnosed concept, correct->question concept, neither->unclassified_count, tracks per-cell pending, and returns builds_on', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id, full_name: 'Kofi Mensah' });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id, subject: 'Mathematics' });
    db.enrollStudent(cls.id, student.id);

    const cPrereq = db.makeConcept({ subject: 'Mathematics', name: 'Equivalent fractions' });
    const cAdd = db.makeConcept({ subject: 'Mathematics', name: 'Adding fractions' });
    const cLinear = db.makeConcept({ subject: 'Mathematics', name: 'Solving linear equations' });
    db.addConceptPrerequisite(cAdd.id, cPrereq.id);

    // q1 tagged cAdd: student gets it WRONG, AI diagnoses root gap as cPrereq
    const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, topic: 'Fractions', content: 'Q1', concept_id: cAdd.id });
    // q2 tagged cAdd: student gets it CORRECT (analysis.concept_id = null -> falls back to question.concept_id = cAdd)
    const q2 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, topic: 'Fractions', content: 'Q2', concept_id: cAdd.id });
    // q3 untagged: student gets it WRONG with analysis.concept_id = null -> unclassified_count = 1
    const q3 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, topic: 'Misc', content: 'Q3', concept_id: null });
    // q4 tagged cLinear: pending analysis -> cell has attempts: 0, pending: 1, level: 'none'
    const q4 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, topic: 'Algebra', content: 'Q4', concept_id: cLinear.id });

    const quiz = db.makeQuiz({
      class_id: cls.id,
      status: 'published',
      question_ids: [q1.id, q2.id, q3.id, q4.id],
    });

    db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: q1.id,
      student_id: student.id,
      mode: 'incorrect',
      analysis: { concept_id: cPrereq.id, root_gap: 'Could not find common denominator' },
    });
    db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: q2.id,
      student_id: student.id,
      mode: 'correct',
      analysis: { concept_id: null },
    });
    db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: q3.id,
      student_id: student.id,
      mode: 'incorrect',
      analysis: { concept_id: null, root_gap: 'Unmapped mistake' },
    });
    db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: q4.id,
      student_id: student.id,
      mode: 'pending',
    });

    const auth = `Bearer ${tokenFor(teacher)}`;

    // 1. Heatmap in concept mode
    db.resetCallCount();
    const hm = await request(app)
      .get(`/insights/${cls.id}/heatmap?groupBy=concept`)
      .set('Authorization', auth);
    expect(hm.status).toBe(200);
    expect(hm.body.group_by).toBe('concept');
    expect(hm.body.unclassified_count).toBe(1);
    expect(hm.body.pending_analysis_count).toBe(1);
    expect(hm.body.topics.map((t) => t.label)).toEqual([
      'Adding fractions',
      'Equivalent fractions',
      'Solving linear equations',
    ]);

    const row = hm.body.students[0];
    // Correct answer counted for question's tagged concept (cAdd)
    expect(row.cells[cAdd.id]).toEqual({
      attempts: 1,
      correct: 1,
      pending: 0,
      accuracy: 1,
      level: 'strong',
    });
    // Wrong answer counted against diagnosed root concept (cPrereq)
    expect(row.cells[cPrereq.id]).toEqual({
      attempts: 1,
      correct: 0,
      pending: 0,
      accuracy: 0,
      level: 'critical',
    });
    // Pending answer attributed to question's tagged concept (cLinear), level stays 'none'
    expect(row.cells[cLinear.id]).toEqual({
      attempts: 0,
      correct: 0,
      pending: 1,
      accuracy: null,
      level: 'none',
    });

    // Only ONE batched concepts lookup query for the entire heatmap request
    expect(db.getCallLog().filter((e) => e.table === 'concepts')).toHaveLength(1);

    // 2. Topic drill-down in concept mode -> builds_on + common_gaps
    const conceptDetail = await request(app)
      .get(`/insights/${cls.id}/topic?key=${cAdd.id}&groupBy=concept`)
      .set('Authorization', auth);
    expect(conceptDetail.status).toBe(200);
    expect(conceptDetail.body.group_by).toBe('concept');
    expect(conceptDetail.body.topic.label).toBe('Adding fractions');
    expect(conceptDetail.body.builds_on).toEqual(['Equivalent fractions']);

    const prereqDetail = await request(app)
      .get(`/insights/${cls.id}/topic?key=${cPrereq.id}&groupBy=concept`)
      .set('Authorization', auth);
    expect(prereqDetail.status).toBe(200);
    expect(prereqDetail.body.summary.attempts).toBe(1);
    expect(prereqDetail.body.common_gaps).toEqual([
      { root_gap: 'Could not find common denominator', count: 1 },
    ]);
    expect(prereqDetail.body.builds_on).toEqual([]);

    // 3. Student detail: answers[] include `concept` in BOTH topic and concept modes
    const studentTopicMode = await request(app)
      .get(`/insights/${cls.id}/students/${student.id}`)
      .set('Authorization', auth);
    expect(studentTopicMode.status).toBe(200);
    expect(studentTopicMode.body.group_by).toBe('topic');
    const q1AnsTopic = studentTopicMode.body.answers.find((a) => a.question_id === q1.id);
    const q2AnsTopic = studentTopicMode.body.answers.find((a) => a.question_id === q2.id);
    const q3AnsTopic = studentTopicMode.body.answers.find((a) => a.question_id === q3.id);
    expect(q1AnsTopic.concept).toBe('Equivalent fractions');
    expect(q2AnsTopic.concept).toBe('Adding fractions');
    expect(q3AnsTopic.concept).toBeNull();

    const studentConceptMode = await request(app)
      .get(`/insights/${cls.id}/students/${student.id}?groupBy=concept`)
      .set('Authorization', auth);
    expect(studentConceptMode.status).toBe(200);
    expect(studentConceptMode.body.group_by).toBe('concept');
    expect(studentConceptMode.body.unclassified_count).toBe(1);
    expect(studentConceptMode.body.topics.map((t) => t.label)).toEqual([
      'Adding fractions',
      'Equivalent fractions',
      'Solving linear equations',
    ]);
  });

  it('GET /insights/:classId/roster computes completion and overdue flags with a fake clock and handles empty/no-quiz classes', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00Z'));

    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const otherTeacher = db.makeTeacher({ school_id: school.id });
    const sZara = db.makeStudent({ school_id: school.id, full_name: 'Zara Mensah' });
    const sAma = db.makeStudent({ school_id: school.id, full_name: 'Ama Boateng' });

    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id, subject: 'Mathematics' });
    db.enrollStudent(cls.id, sZara.id);
    db.enrollStudent(cls.id, sAma.id);

    const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, topic: 'Fractions', content: 'Q1' });
    const q2 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, topic: 'Fractions', content: 'Q2' });

    // Published, past due -> overdue if incomplete
    const overdueQuiz = db.makeQuiz({
      class_id: cls.id,
      title: 'Quiz 1 (Past Due)',
      status: 'published',
      due_at: '2026-06-10T12:00:00Z',
      question_ids: [q1.id, q2.id],
    });
    // Closed, past due -> NOT overdue even if incomplete
    const closedQuiz = db.makeQuiz({
      class_id: cls.id,
      title: 'Quiz 2 (Closed)',
      status: 'closed',
      due_at: '2026-06-01T12:00:00Z',
      question_ids: [q1.id],
    });
    // Draft -> excluded from roster
    db.makeQuiz({
      class_id: cls.id,
      title: 'Draft Quiz',
      status: 'draft',
      due_at: '2026-06-01T12:00:00Z',
      question_ids: [q1.id],
    });

    // Ama completed overdueQuiz (1 analysed, 1 pending -> submitted_count=2, analysed_count=1, completed=true, overdue=false)
    db.makeSubmissionWithAnalysis({ quiz_id: overdueQuiz.id, question_id: q1.id, student_id: sAma.id, mode: 'correct' });
    db.makeSubmissionWithAnalysis({ quiz_id: overdueQuiz.id, question_id: q2.id, student_id: sAma.id, mode: 'pending' });
    // Zara only submitted 1 of 2 on overdueQuiz -> completed=false, overdue=true
    db.makeSubmissionWithAnalysis({ quiz_id: overdueQuiz.id, question_id: q1.id, student_id: sZara.id, mode: 'incorrect' });

    // Student gets 403, other teacher gets 403
    expect(
      (await request(app).get(`/insights/${cls.id}/roster`).set('Authorization', `Bearer ${tokenFor(sAma)}`)).status
    ).toBe(403);
    expect(
      (await request(app).get(`/insights/${cls.id}/roster`).set('Authorization', `Bearer ${tokenFor(otherTeacher)}`)).status
    ).toBe(403);

    const res = await request(app)
      .get(`/insights/${cls.id}/roster`)
      .set('Authorization', `Bearer ${tokenFor(teacher)}`);

    expect(res.status).toBe(200);
    // Draft quiz excluded; only published & closed returned
    expect(res.body.quizzes.map((q) => q.title)).toEqual(['Quiz 1 (Past Due)', 'Quiz 2 (Closed)']);
    // Students ordered alphabetically by full_name
    expect(res.body.students.map((s) => s.full_name)).toEqual(['Ama Boateng', 'Zara Mensah']);
    expect(res.body.students[0].joined_at).toBeTruthy();

    const amaOverdue = res.body.students[0].quizzes.find((q) => q.quiz_id === overdueQuiz.id);
    expect(amaOverdue).toMatchObject({
      question_count: 2,
      submitted_count: 2,
      analysed_count: 1,
      completed: true,
      overdue: false,
    });

    const amaClosed = res.body.students[0].quizzes.find((q) => q.quiz_id === closedQuiz.id);
    expect(amaClosed).toMatchObject({
      submitted_count: 0,
      completed: false,
      overdue: false,
    });

    const zaraOverdue = res.body.students[1].quizzes.find((q) => q.quiz_id === overdueQuiz.id);
    expect(zaraOverdue).toMatchObject({
      question_count: 2,
      submitted_count: 1,
      analysed_count: 1,
      completed: false,
      overdue: true,
    });

    // Empty class & no-quiz class return empty arrays
    const emptyClass = db.makeClass({ teacher_id: teacher.id, school_id: school.id, name: 'Empty' });
    const emptyRoster = await request(app)
      .get(`/insights/${emptyClass.id}/roster`)
      .set('Authorization', `Bearer ${tokenFor(teacher)}`);
    expect(emptyRoster.status).toBe(200);
    expect(emptyRoster.body).toEqual({ students: [], quizzes: [] });

    const emptyOverview = await request(app)
      .get(`/insights/${emptyClass.id}/overview`)
      .set('Authorization', `Bearer ${tokenFor(teacher)}`);
    expect(emptyOverview.status).toBe(200);
    expect(emptyOverview.body.top_gaps).toEqual([]);
    expect(emptyOverview.body.needs_attention).toEqual([]);
    expect(emptyOverview.body.students_needing_attention).toBe(0);
  });

  it('overview top_gaps matches report ranking exactly, and needs_attention enforces min-answers rule and sorting', () => {
    const now = new Date('2026-06-15T12:00:00Z');
    const dataset = {
      class: { id: 'cls-1', name: 'JHS 2A', subject: 'Mathematics' },
      students: [
        { id: 's-both', full_name: 'Kofi Both', joined_at: '2026-01-01T00:00:00Z' },
        { id: 's-low-a', full_name: 'Ama Low', joined_at: '2026-01-01T00:00:00Z' },
        { id: 's-low-b', full_name: 'Ben Lower', joined_at: '2026-01-01T00:00:00Z' },
        { id: 's-overdue-few', full_name: 'Esi OverdueFew', joined_at: '2026-01-01T00:00:00Z' },
        { id: 's-too-few', full_name: 'Yao TooFew', joined_at: '2026-01-01T00:00:00Z' },
      ],
      questions: [
        { id: 'q1', topic: 'Fractions', topic_key: 'fractions' },
        { id: 'q2', topic: 'Fractions', topic_key: 'fractions' },
        { id: 'q3', topic: 'Algebra', topic_key: 'algebra' },
        { id: 'q4', topic: 'Geometry', topic_key: 'geometry' },
      ],
      quizzes: [
        {
          id: 'qz-overdue',
          title: 'Overdue Quiz',
          status: 'published',
          due_at: '2026-06-01T00:00:00Z',
          created_at: '2026-05-01T00:00:00Z',
          question_ids: ['q1', 'q2'],
          question_count: 2,
        },
      ],
      answers: [
        // s-both: 3 usable (1/3 = 0.333 -> low_average) AND incomplete on qz-overdue (only q1) -> both reasons!
        { submission_id: 'a1', quiz_id: 'qz-overdue', question_id: 'q1', student_id: 's-both', topic_key: 'fractions', analysed: true, is_correct: false, root_gap: 'LCM' },
        { submission_id: 'a2', quiz_id: 'qz-other', question_id: 'q3', student_id: 's-both', topic_key: 'algebra', analysed: true, is_correct: false, root_gap: 'Signs' },
        { submission_id: 'a3', quiz_id: 'qz-other', question_id: 'q4', student_id: 's-both', topic_key: 'geometry', analysed: true, is_correct: true },

        // s-low-a: 3 usable (1/3 = 0.333 -> low_average), completed qz-overdue
        { submission_id: 'b1', quiz_id: 'qz-overdue', question_id: 'q1', student_id: 's-low-a', topic_key: 'fractions', analysed: true, is_correct: false, root_gap: 'LCM' },
        { submission_id: 'b2', quiz_id: 'qz-overdue', question_id: 'q2', student_id: 's-low-a', topic_key: 'fractions', analysed: true, is_correct: false, root_gap: 'LCM' },
        { submission_id: 'b3', quiz_id: 'qz-other', question_id: 'q3', student_id: 's-low-a', topic_key: 'algebra', analysed: true, is_correct: true },

        // s-low-b: 3 usable (0/3 = 0.0 -> low_average, lower than s-low-a), completed qz-overdue
        { submission_id: 'c1', quiz_id: 'qz-overdue', question_id: 'q1', student_id: 's-low-b', topic_key: 'fractions', analysed: true, is_correct: false, root_gap: 'LCM' },
        { submission_id: 'c2', quiz_id: 'qz-overdue', question_id: 'q2', student_id: 's-low-b', topic_key: 'fractions', analysed: true, is_correct: false, root_gap: 'LCM' },
        { submission_id: 'c3', quiz_id: 'qz-other', question_id: 'q3', student_id: 's-low-b', topic_key: 'algebra', analysed: true, is_correct: false, root_gap: 'Signs' },

        // s-overdue-few: only 1 usable answer (< 3 -> average_accuracy null, NOT low_average), incomplete on qz-overdue -> overdue_quiz only
        { submission_id: 'd1', quiz_id: 'qz-overdue', question_id: 'q1', student_id: 's-overdue-few', topic_key: 'fractions', analysed: true, is_correct: false, root_gap: 'LCM' },

        // s-too-few: only 2 usable (0/2, < NEEDS_ATTENTION_MIN_ANSWERS=3) and completed qz-overdue -> NOT in needs_attention
        { submission_id: 'e1', quiz_id: 'qz-overdue', question_id: 'q1', student_id: 's-too-few', topic_key: 'fractions', analysed: true, is_correct: false, root_gap: 'LCM' },
        { submission_id: 'e2', quiz_id: 'qz-overdue', question_id: 'q2', student_id: 's-too-few', topic_key: 'fractions', analysed: true, is_correct: false, root_gap: 'LCM' },
      ],
    };

    expect(NEEDS_ATTENTION_MIN_ANSWERS).toBe(3);

    const overview = buildOverview(dataset, { now });
    const reportPlan = prepareReportCandidates(dataset);

    // top_gaps and report candidates must agree identically in order and stats
    expect(overview.top_gaps.map((g) => g.key)).toEqual(
      reportPlan.candidates.map((c) => c.topic_key)
    );
    expect(overview.top_gaps.map((g) => ({
      accuracy: g.accuracy,
      attempts: g.attempts,
      students_struggling: g.students_struggling,
    }))).toEqual(
      reportPlan.candidates.map((c) => ({
        accuracy: c.evidence.accuracy,
        attempts: c.evidence.attempts,
        students_struggling: c.evidence.students_affected,
      }))
    );

    // needs_attention order: more reasons first (s-both), then lowest accuracy (s-low-b 0.0 < s-low-a 0.333 < s-overdue-few null)
    // s-too-few excluded (only 2 answers, completed overdue quiz)
    expect(overview.students_needing_attention).toBe(overview.needs_attention.length);
    expect(overview.needs_attention.map((s) => s.id)).toEqual([
      's-both',
      's-low-b',
      's-low-a',
      's-overdue-few',
    ]);
    expect(overview.needs_attention[0].reasons).toEqual(['low_average', 'overdue_quiz']);
    expect(overview.needs_attention[0].overdue_quizzes).toEqual([
      { quiz_id: 'qz-overdue', title: 'Overdue Quiz' },
    ]);
    expect(overview.needs_attention[3].reasons).toEqual(['overdue_quiz']);
    expect(overview.needs_attention[3].average_accuracy).toBeNull();
  });

  describe('Persisted class reports (POST & GET /insights/:classId/report)', () => {
    function seedReportFixture() {
      const school = db.makeSchool();
      const teacher = db.makeTeacher({ school_id: school.id, full_name: 'Ms. Abena Owusu' });
      const otherTeacher = db.makeTeacher({ school_id: school.id, full_name: 'Mr. Kwesi Other' });
      const studentA = db.makeStudent({ school_id: school.id, full_name: 'Akua SecretName' });
      const studentB = db.makeStudent({ school_id: school.id, full_name: 'Yaw SecretName' });

      const cls = db.makeClass({
        teacher_id: teacher.id,
        school_id: school.id,
        name: 'JHS 2A Maths',
        subject: 'Mathematics',
      });
      db.enrollStudent(cls.id, studentA.id);
      db.enrollStudent(cls.id, studentB.id);

      const cFractions = db.makeConcept({ subject: 'Mathematics', name: 'Adding fractions' });
      const q1 = db.makeQuestion({
        class_id: cls.id,
        teacher_id: teacher.id,
        topic: 'Fractions',
        content: 'Compute 1/2 + 1/3',
        concept_id: cFractions.id,
      });
      const q2 = db.makeQuestion({
        class_id: cls.id,
        teacher_id: teacher.id,
        topic: 'Fractions',
        content: 'Compute 1/4 + 2/5',
        concept_id: cFractions.id,
      });
      const q3 = db.makeQuestion({
        class_id: cls.id,
        teacher_id: teacher.id,
        topic: 'Fractions',
        content: 'Compute 2/3 + 1/6',
        concept_id: cFractions.id,
      });
      const quiz1 = db.makeQuiz({
        class_id: cls.id,
        title: 'Fractions Quiz 1',
        status: 'published',
        question_ids: [q1.id, q2.id, q3.id],
      });

      // 5 usable analysed answers (meets REPORT_MIN_CLASS_ANSWERS=5)
      db.makeSubmissionWithAnalysis({
        quiz_id: quiz1.id,
        question_id: q1.id,
        student_id: studentA.id,
        answer_content: 'RAW_SECRET_ANSWER_ALPHA',
        mode: 'incorrect',
        root_gap: 'Adding denominators directly',
        concept_id: cFractions.id,
      });
      db.makeSubmissionWithAnalysis({
        quiz_id: quiz1.id,
        question_id: q2.id,
        student_id: studentA.id,
        answer_content: 'RAW_SECRET_ANSWER_BETA',
        mode: 'incorrect',
        root_gap: 'Adding denominators directly',
        concept_id: cFractions.id,
      });
      db.makeSubmissionWithAnalysis({
        quiz_id: quiz1.id,
        question_id: q3.id,
        student_id: studentA.id,
        answer_content: 'RAW_SECRET_ANSWER_GAMMA',
        mode: 'incorrect',
        root_gap: 'LCM confusion',
        concept_id: cFractions.id,
      });
      db.makeSubmissionWithAnalysis({
        quiz_id: quiz1.id,
        question_id: q1.id,
        student_id: studentB.id,
        answer_content: 'RAW_SECRET_ANSWER_DELTA',
        mode: 'correct',
      });
      db.makeSubmissionWithAnalysis({
        quiz_id: quiz1.id,
        question_id: q2.id,
        student_id: studentB.id,
        answer_content: 'RAW_SECRET_ANSWER_EPSILON',
        mode: 'incorrect',
        root_gap: 'Adding denominators directly',
        concept_id: cFractions.id,
      });

      return { school, teacher, otherTeacher, studentA, studentB, cls, quiz1, q1, q2, q3, cFractions };
    }

    it('persists POST report, returns it from GET with zero AI calls, verifies zero PII in AI prompt, and resolves former students to null', async () => {
      const { teacher, otherTeacher, studentA, studentB, cls, q3 } = seedReportFixture();
      const auth = `Bearer ${tokenFor(teacher)}`;

      // Students and non-owning teachers get 403 on GET and POST
      expect(
        (await request(app).get(`/insights/${cls.id}/report`).set('Authorization', `Bearer ${tokenFor(studentA)}`)).status
      ).toBe(403);
      expect(
        (await request(app).get(`/insights/${cls.id}/report`).set('Authorization', `Bearer ${tokenFor(otherTeacher)}`)).status
      ).toBe(403);
      expect(
        (await request(app).post(`/insights/${cls.id}/report`).set('Authorization', `Bearer ${tokenFor(studentA)}`)).status
      ).toBe(403);
      expect(
        (await request(app).post(`/insights/${cls.id}/report`).set('Authorization', `Bearer ${tokenFor(otherTeacher)}`)).status
      ).toBe(403);

      // Before any report is generated, GET returns { report: null } with zero AI calls
      const emptyGet = await request(app)
        .get(`/insights/${cls.id}/report`)
        .set('Authorization', auth);
      expect(emptyGet.status).toBe(200);
      expect(emptyGet.body).toEqual({ report: null });
      expect(aiMock.generateJson).not.toHaveBeenCalled();

      // Mock AI response
      aiMock.generateJson.mockResolvedValueOnce(
        JSON.stringify({
          headline: 'Fractions denominators need a focused 15-minute reteach.',
          gaps: [
            {
              topic: 'Fractions',
              summary: 'Most students added denominators instead of finding a common denominator.',
              suggested_action: 'Model equivalent fractions using fraction strips.',
            },
          ],
          teaching_actions: [
            {
              action: 'Re-teach LCM with visual bars',
              why: 'Directly addresses adding denominators',
              estimated_minutes: 15,
            },
            {
              action: 'Guided pair practice on 3 problems',
              why: 'Builds fluency before independent work',
              estimated_minutes: 10,
            },
          ],
          students_to_check_in_with: ['Student 1', 'Student 2', 'Student 99'],
          warmup_question: 'Find the sum of 1/2 and 1/4 and explain why the denominator is not 6.',
        })
      );

      // POST generates and persists
      const postRes = await request(app)
        .post(`/insights/${cls.id}/report`)
        .set('Authorization', auth);

      expect(postRes.status).toBe(200);
      expect(aiMock.generateJson).toHaveBeenCalledTimes(1);

      // Inspect exact AI prompt: NO student names, emails, UUIDs, or raw answers
      const [sysPrompt, userMsg] = aiMock.generateJson.mock.calls[0];
      const combinedPrompt = `${sysPrompt}\n${userMsg}`;
      expect(combinedPrompt).not.toContain('Akua SecretName');
      expect(combinedPrompt).not.toContain('Yaw SecretName');
      expect(combinedPrompt).not.toContain(studentA.id);
      expect(combinedPrompt).not.toContain(studentB.id);
      expect(combinedPrompt).not.toContain('@gapmap.test');
      expect(combinedPrompt).not.toContain('RAW_SECRET_ANSWER_');
      expect(combinedPrompt).toContain('Student 1');
      expect(combinedPrompt).toContain('Student 2');

      expect(postRes.body.id).toBeTruthy();
      expect(postRes.body.ai_generated).toBe(true);
      expect(postRes.body.status).toBe('ready');
      expect(postRes.body.headline).toBe('Fractions denominators need a focused 15-minute reteach.');
      expect(postRes.body.teaching_actions).toHaveLength(2);
      expect(postRes.body.warmup_question).toContain('1/2');
      expect(postRes.body.stale).toBe(false);
      expect(postRes.body.new_analysed_since).toBe(0);
      // Student 1 = studentA (0% accuracy), Student 2 = studentB (50% accuracy); Student 99 dropped
      expect(postRes.body.students_to_check_in_with).toEqual([
        { label: 'Student 1', student_id: studentA.id, full_name: 'Akua SecretName' },
        { label: 'Student 2', student_id: studentB.id, full_name: 'Yaw SecretName' },
      ]);

      // Stored content JSONB has IDs only, NEVER student names
      const storedRows = await db.client.from('class_summaries').select('*').eq('class_id', cls.id);
      expect(storedRows.data).toHaveLength(1);
      const serializedContent = JSON.stringify(storedRows.data[0].content);
      expect(serializedContent).not.toContain('Akua SecretName');
      expect(serializedContent).not.toContain('Yaw SecretName');
      expect(storedRows.data[0].content.student_label_map).toEqual({
        'Student 1': studentA.id,
        'Student 2': studentB.id,
      });

      // GET returns the saved report with ZERO additional AI calls
      const getRes = await request(app)
        .get(`/insights/${cls.id}/report`)
        .set('Authorization', auth);
      expect(getRes.status).toBe(200);
      expect(aiMock.generateJson).toHaveBeenCalledTimes(1);
      expect(getRes.body.id).toBe(postRes.body.id);
      expect(getRes.body.headline).toBe(postRes.body.headline);
      expect(getRes.body.stale).toBe(false);
      expect(getRes.body.new_analysed_since).toBe(0);

      // New analysed submission flips stale -> true and new_analysed_since -> 1
      db.makeSubmissionWithAnalysis({
        question_id: q3.id,
        student_id: studentB.id,
        mode: 'correct',
      });
      const staleGet = await request(app)
        .get(`/insights/${cls.id}/report`)
        .set('Authorization', auth);
      expect(staleGet.status).toBe(200);
      expect(staleGet.body.stale).toBe(true);
      expect(staleGet.body.new_analysed_since).toBe(1);

      // Regenerating clears stale and keeps history (2 rows in class_summaries)
      aiMock.generateJson.mockResolvedValueOnce(
        JSON.stringify({
          headline: 'Updated fractions headline.',
          gaps: [{ topic: 'Fractions', summary: 'Updated summary.', suggested_action: 'Updated action.' }],
          teaching_actions: [{ action: 'Practice', why: 'Reinforce', estimated_minutes: 10 }],
          students_to_check_in_with: ['Student 1', 'Student 2'],
          warmup_question: 'What is 1/3 + 1/6?',
        })
      );
      const regenRes = await request(app)
        .post(`/insights/${cls.id}/report`)
        .set('Authorization', auth);
      expect(regenRes.status).toBe(200);
      expect(regenRes.body.id).not.toBe(postRes.body.id);
      expect(regenRes.body.stale).toBe(false);
      expect(regenRes.body.new_analysed_since).toBe(0);

      const historyRows = await db.client.from('class_summaries').select('id').eq('class_id', cls.id);
      expect(historyRows.data).toHaveLength(2);

      // Former-student resolution: unenroll studentA -> full_name resolves to null
      await db.client
        .from('class_enrollments')
        .delete()
        .eq('class_id', cls.id)
        .eq('student_id', studentA.id);

      const afterLeaveGet = await request(app)
        .get(`/insights/${cls.id}/report`)
        .set('Authorization', auth);
      expect(afterLeaveGet.status).toBe(200);
      expect(afterLeaveGet.body.students_to_check_in_with).toEqual([
        { label: 'Student 1', student_id: studentA.id, full_name: null },
        { label: 'Student 2', student_id: studentB.id, full_name: 'Yaw SecretName' },
      ]);
    });

    it('keeps scopes (quizId and groupBy) completely independent', async () => {
      const { teacher, cls, quiz1 } = seedReportFixture();
      const auth = `Bearer ${tokenFor(teacher)}`;

      aiMock.generateJson.mockResolvedValueOnce(
        JSON.stringify({
          headline: 'Topic all-quizzes report.',
          gaps: [{ topic: 'Fractions', summary: 'Topic summary.', suggested_action: 'Action.' }],
          teaching_actions: [],
          students_to_check_in_with: ['Student 1'],
          warmup_question: null,
        })
      );
      const topicAll = await request(app)
        .post(`/insights/${cls.id}/report?groupBy=topic`)
        .set('Authorization', auth);
      expect(topicAll.status).toBe(200);

      // Concept mode and quiz-scoped topic mode have no report yet
      const conceptBefore = await request(app)
        .get(`/insights/${cls.id}/report?groupBy=concept`)
        .set('Authorization', auth);
      expect(conceptBefore.status).toBe(200);
      expect(conceptBefore.body).toEqual({ report: null });

      const quizBefore = await request(app)
        .get(`/insights/${cls.id}/report?quizId=${quiz1.id}&groupBy=topic`)
        .set('Authorization', auth);
      expect(quizBefore.status).toBe(200);
      expect(quizBefore.body).toEqual({ report: null });

      // Generate concept-mode report
      aiMock.generateJson.mockResolvedValueOnce(
        JSON.stringify({
          headline: 'Concept mode report.',
          gaps: [{ topic: 'Adding fractions', summary: 'Concept summary.', suggested_action: 'Action.' }],
          teaching_actions: [],
          students_to_check_in_with: ['Student 1'],
          warmup_question: null,
        })
      );
      const conceptPost = await request(app)
        .post(`/insights/${cls.id}/report?groupBy=concept`)
        .set('Authorization', auth);
      expect(conceptPost.status).toBe(200);
      expect(conceptPost.body.group_by).toBe('concept');
      expect(conceptPost.body.headline).toBe('Concept mode report.');

      // Both scopes independently return their own latest reports
      const topicGet = await request(app)
        .get(`/insights/${cls.id}/report?groupBy=topic`)
        .set('Authorization', auth);
      const conceptGet = await request(app)
        .get(`/insights/${cls.id}/report?groupBy=concept`)
        .set('Authorization', auth);
      expect(topicGet.body.id).toBe(topicAll.body.id);
      expect(conceptGet.body.id).toBe(conceptPost.body.id);
      expect(topicGet.body.headline).toBe('Topic all-quizzes report.');
      expect(conceptGet.body.headline).toBe('Concept mode report.');
    });

    it('applies reportLimiter exclusively to POST and never to GET', async () => {
      const { teacher, cls } = seedReportFixture();
      const auth = `Bearer ${tokenFor(teacher)}`;

      // 7 GET requests must all succeed with 200 (not limited by reportLimiter's max=5)
      for (let i = 0; i < 7; i += 1) {
        const res = await request(app)
          .get(`/insights/${cls.id}/report`)
          .set('Authorization', auth);
        expect(res.status).toBe(200);
      }

      // 5 POST requests succeed (using fallback so no mock setup needed), 6th hits 429
      aiMock.generateJson.mockRejectedValue(new Error('offline'));
      for (let i = 0; i < 5; i += 1) {
        const res = await request(app)
          .post(`/insights/${cls.id}/report`)
          .set('Authorization', auth);
        expect(res.status).toBe(200);
        expect(res.body.status).toBe('fallback');
      }

      const sixthPost = await request(app)
        .post(`/insights/${cls.id}/report`)
        .set('Authorization', auth);
      expect(sixthPost.status).toBe(429);

      // GET still works even while POST is rate-limited
      const getWhileLimited = await request(app)
        .get(`/insights/${cls.id}/report`)
        .set('Authorization', auth);
      expect(getWhileLimited.status).toBe(200);
      expect(getWhileLimited.body.status).toBe('fallback');
    });
  });

  describe('Attempt-aware insights (?attempt=latest|first|best)', () => {
    function seedTwoAttemptFixture() {
      const school = db.makeSchool();
      const teacher = db.makeTeacher({ school_id: school.id });
      const student = db.makeStudent({ school_id: school.id, full_name: 'Ama TwoAttempt' });
      const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id, subject: 'Mathematics' });
      db.enrollStudent(cls.id, student.id);

      const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, topic: 'Fractions', type: 'short' });
      const q2 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, topic: 'Fractions', type: 'short' });
      const q3 = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id, topic: 'Algebra', type: 'short' });
      const quiz = db.makeQuiz({
        class_id: cls.id,
        title: 'Multi-attempt Quiz',
        status: 'published',
        max_attempts: 3,
        question_ids: [q1.id, q2.id, q3.id],
      });

      // Attempt 1: 1/3 correct (q1 correct, q2 wrong, q3 wrong)
      db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q1.id, student_id: student.id, attempt_number: 1, submitted_at: '2026-06-01T10:00:00Z', mode: 'correct' });
      db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q2.id, student_id: student.id, attempt_number: 1, submitted_at: '2026-06-01T10:01:00Z', mode: 'incorrect' });
      db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q3.id, student_id: student.id, attempt_number: 1, submitted_at: '2026-06-01T10:02:00Z', mode: 'incorrect' });

      // Attempt 2: 3/3 correct (best!)
      db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q1.id, student_id: student.id, attempt_number: 2, submitted_at: '2026-06-02T10:00:00Z', mode: 'correct' });
      db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q2.id, student_id: student.id, attempt_number: 2, submitted_at: '2026-06-02T10:01:00Z', mode: 'correct' });
      db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q3.id, student_id: student.id, attempt_number: 2, submitted_at: '2026-06-02T10:02:00Z', mode: 'correct' });

      // Attempt 3: 2/3 correct (latest)
      db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q1.id, student_id: student.id, attempt_number: 3, submitted_at: '2026-06-03T10:00:00Z', mode: 'correct' });
      db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q2.id, student_id: student.id, attempt_number: 3, submitted_at: '2026-06-03T10:01:00Z', mode: 'correct' });
      db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q3.id, student_id: student.id, attempt_number: 3, submitted_at: '2026-06-03T10:02:00Z', mode: 'incorrect' });

      return { teacher, student, cls, quiz, q1, q2, q3 };
    }

    it('supports attempt=latest|first|best across overview, heatmap, student detail, topic, roster, and rejects invalid attempt with 400', async () => {
      const { teacher, student, cls, quiz } = seedTwoAttemptFixture();
      const auth = `Bearer ${tokenFor(teacher)}`;

      // Invalid attempt param -> 400 on every route
      for (const path of [
        `/insights/${cls.id}/overview?attempt=invalid`,
        `/insights/${cls.id}/heatmap?attempt=invalid`,
        `/insights/${cls.id}/students/${student.id}?attempt=invalid`,
        `/insights/${cls.id}/topic?key=fractions&attempt=invalid`,
        `/insights/${cls.id}/report?attempt=invalid`,
      ]) {
        const res = await request(app).get(path).set('Authorization', auth);
        expect(res.status, path).toBe(400);
      }

      // Roster reports attempts_used = 3
      const rosterRes = await request(app)
        .get(`/insights/${cls.id}/roster`)
        .set('Authorization', auth);
      expect(rosterRes.status).toBe(200);
      expect(rosterRes.body.students[0].quizzes[0].attempts_used).toBe(3);

      // Overview: first=1/3, best=3/3, latest=2/3
      const [ovFirst, ovBest, ovLatest, ovDefault] = await Promise.all([
        request(app).get(`/insights/${cls.id}/overview?quizId=${quiz.id}&attempt=first`).set('Authorization', auth),
        request(app).get(`/insights/${cls.id}/overview?quizId=${quiz.id}&attempt=best`).set('Authorization', auth),
        request(app).get(`/insights/${cls.id}/overview?quizId=${quiz.id}&attempt=latest`).set('Authorization', auth),
        request(app).get(`/insights/${cls.id}/overview?quizId=${quiz.id}`).set('Authorization', auth),
      ]);
      expect(ovFirst.body.class_accuracy).toBeCloseTo(1 / 3, 5);
      expect(ovBest.body.class_accuracy).toBeCloseTo(1, 5);
      expect(ovLatest.body.class_accuracy).toBeCloseTo(2 / 3, 5);
      expect(ovDefault.body.class_accuracy).toBeCloseTo(2 / 3, 5);

      // Heatmap respects attempt mode
      const hmBest = await request(app)
        .get(`/insights/${cls.id}/heatmap?quizId=${quiz.id}&attempt=best`)
        .set('Authorization', auth);
      expect(hmBest.body.students[0].overall_accuracy).toBeCloseTo(1, 5);

      // Topic detail respects attempt mode
      const topicFirst = await request(app)
        .get(`/insights/${cls.id}/topic?key=fractions&quizId=${quiz.id}&attempt=first`)
        .set('Authorization', auth);
      expect(topicFirst.status).toBe(200);
      expect(topicFirst.body.summary.accuracy).toBeCloseTo(0.5, 5);

      // Student detail includes attempt_number on answers and full attempts[] summary with scores
      const detailBest = await request(app)
        .get(`/insights/${cls.id}/students/${student.id}?quizId=${quiz.id}&attempt=best`)
        .set('Authorization', auth);
      expect(detailBest.status).toBe(200);
      expect(detailBest.body.answers.every((a) => a.attempt_number === 2)).toBe(true);
      expect(detailBest.body.attempts).toEqual([
        { quiz_id: quiz.id, attempt_number: 1, submitted_at: '2026-06-01T10:02:00Z', score: 1 / 3 },
        { quiz_id: quiz.id, attempt_number: 2, submitted_at: '2026-06-02T10:02:00Z', score: 1 },
        { quiz_id: quiz.id, attempt_number: 3, submitted_at: '2026-06-03T10:02:00Z', score: 2 / 3 },
      ]);
    });

    it('persists saved reports and computes staleness separately per attempt_mode', async () => {
      const { teacher, cls, quiz, q1, q2, q3 } = seedTwoAttemptFixture();
      const auth = `Bearer ${tokenFor(teacher)}`;
      const schoolId = db.getTable('profiles').find((p) => p.id === teacher.id).school_id;
      const student2 = db.makeStudent({ school_id: schoolId, full_name: 'Kofi Report' });
      db.enrollStudent(cls.id, student2.id);
      // Add 3 usable answers for student2 so the class meets REPORT_MIN_CLASS_ANSWERS (5)
      db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q1.id, student_id: student2.id, attempt_number: 1, submitted_at: '2026-06-01T11:00:00Z', mode: 'incorrect' });
      db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q2.id, student_id: student2.id, attempt_number: 1, submitted_at: '2026-06-01T11:01:00Z', mode: 'incorrect' });
      db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q3.id, student_id: student2.id, attempt_number: 1, submitted_at: '2026-06-01T11:02:00Z', mode: 'correct' });

      aiMock.generateJson.mockRejectedValue(new Error('offline'));

      // Generate report for 'first' only
      const postFirst = await request(app)
        .post(`/insights/${cls.id}/report?quizId=${quiz.id}&attempt=first`)
        .set('Authorization', auth);
      expect(postFirst.status).toBe(200);
      expect(postFirst.body.status).toBe('fallback');

      // GET for 'first' finds it and is not stale; GET for 'best' and 'latest' return null
      const getFirst = await request(app)
        .get(`/insights/${cls.id}/report?quizId=${quiz.id}&attempt=first`)
        .set('Authorization', auth);
      expect(getFirst.status).toBe(200);
      expect(getFirst.body.id).toBe(postFirst.body.id);
      expect(getFirst.body.stale).toBe(false);

      const getBest = await request(app)
        .get(`/insights/${cls.id}/report?quizId=${quiz.id}&attempt=best`)
        .set('Authorization', auth);
      expect(getBest.status).toBe(200);
      expect(getBest.body).toEqual({ report: null });

      const savedRows = db.getTable('class_summaries');
      expect(savedRows).toHaveLength(1);
      expect(savedRows[0].attempt_mode).toBe('first');

      // Adding a new usable analysed answer for student2's attempt 2 only affects 'latest'/'best' or
      // adding a brand new student's first attempt makes 'first' stale.
      const student3 = db.makeStudent({ school_id: schoolId, full_name: 'Esi New' });
      db.enrollStudent(cls.id, student3.id);
      db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q1.id, student_id: student3.id, attempt_number: 1, submitted_at: '2026-06-04T10:00:00Z', mode: 'incorrect' });

      const staleFirst = await request(app)
        .get(`/insights/${cls.id}/report?quizId=${quiz.id}&attempt=first`)
        .set('Authorization', auth);
      expect(staleFirst.body.stale).toBe(true);
      expect(staleFirst.body.new_analysed_since).toBe(1);
    });
  });
});
