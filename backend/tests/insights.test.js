import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { buildTestApp } from './helpers/buildTestApp.js';

describe('Insights routes (/insights)', () => {
  let app;
  let db;
  let tokenFor;
  let aiMock;

  beforeEach(async () => {
    ({ app, db, tokenFor, aiMock } = await buildTestApp());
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
});
