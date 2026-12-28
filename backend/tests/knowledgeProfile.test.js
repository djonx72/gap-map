import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestApp } from './helpers/buildTestApp.js';

describe('knowledge profile endpoints', () => {
  let app, db, tokenFor, aiMock;
  beforeEach(async () => { ({ app, db, tokenFor, aiMock } = await buildTestApp()); });

  function setup() {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const otherTeacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const c1 = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    const c2 = db.makeClass({ teacher_id: otherTeacher.id, school_id: school.id });
    db.enrollStudent(c1.id, student.id); db.enrollStudent(c2.id, student.id);
    const origin = db.makeConcept({ name: 'Origin', subject: 'Mathematics' });
    const pre = db.makeConcept({ name: 'Prerequisite', subject: 'Mathematics' });
    db.addConceptPrerequisite(origin.id, pre.id);
    const q1s = Array.from({ length: 6 }, () => db.makeQuestion({ class_id: c1.id, teacher_id: teacher.id, concept_id: origin.id }));
    const preQs = Array.from({ length: 6 }, () => db.makeQuestion({ class_id: c1.id, teacher_id: teacher.id, concept_id: pre.id }));
    const q2 = db.makeQuestion({ class_id: c2.id, teacher_id: otherTeacher.id, concept_id: origin.id });
    const quiz1 = db.makeQuiz({ class_id: c1.id, status: 'published', question_ids: [...q1s, ...preQs].map((q) => q.id) });
    const quiz2 = db.makeQuiz({ class_id: c2.id, status: 'published', question_ids: [q2.id] });
    for (let attempt = 1; attempt <= 2; attempt++) {
      for (let i = 0; i < 3; i++) {
        const submitted_at = `2025-01-0${attempt}T00:00:0${i}Z`;
        for (const questions of [q1s, preQs]) db.makeSubmissionWithAnalysis({ quiz_id: quiz1.id, question_id: questions[(attempt - 1) * 3 + i].id, student_id: student.id, attempt_number: attempt, submitted_at, mode: 'incorrect' });
      }
    }
    db.makeSubmissionWithAnalysis({ quiz_id: quiz2.id, question_id: q2.id, student_id: student.id, attempt_number: 1, submitted_at: '2025-01-04T00:00:00Z', mode: 'correct' });
    return { teacher, otherTeacher, student, c1, c2, origin, pre };
  }

  it('scopes teacher profiles to the selected class and includes own data only', async () => {
    const x = setup();
    const response = await request(app).get(`/insights/${x.c1.id}/students/${x.student.id}/profile`).set('Authorization', `Bearer ${tokenFor(x.teacher)}`);
    expect(response.status).toBe(200);
    const origin = Object.values(response.body.by_subject).flat().find((c) => c.concept_id === x.origin.id);
    expect(origin.level).toBe('gap');
    expect(origin.answers).toBe(6);
    expect(origin.root_gaps).toEqual(['Misapplied fraction addition rule']);
    expect(origin.may_stem_from).toEqual([{ concept_id: x.pre.id, name: 'Prerequisite', level: 'gap', depth: 1 }]);
    expect(origin.prerequisites[0].level).toBe('gap');
    expect(aiMock.callCount).toBe(0);
  });

  it('enforces teacher ownership and hides non-enrolled student identity behind 404', async () => {
    const x = setup();
    const stranger = db.makeStudent({ school_id: x.student.school_id });
    const forbidden = await request(app).get(`/insights/${x.c1.id}/students/${x.student.id}/profile`).set('Authorization', `Bearer ${tokenFor(x.otherTeacher)}`);
    const missing = await request(app).get(`/insights/${x.c1.id}/students/${stranger.id}/profile`).set('Authorization', `Bearer ${tokenFor(x.teacher)}`);
    expect(forbidden.status).toBe(403);
    expect(missing.status).toBe(404);
  });

  it('lets students see only their own profile and excludes deleted classes and quizzes', async () => {
    const x = setup();
    const beforeDelete = await request(app).get('/profile/me').set('Authorization', `Bearer ${tokenFor(x.student)}`);
    expect(beforeDelete.status).toBe(200);
    const beforeOrigin = Object.values(beforeDelete.body.by_subject).flat().find((c) => c.concept_id === x.origin.id);
    expect(beforeOrigin.answers).toBe(7);
    expect(beforeOrigin).not.toHaveProperty('root_gaps');
    expect(beforeOrigin).not.toHaveProperty('prerequisites');

    await db.client.from('quizzes').update({ deleted_at: '2025-02-01T00:00:00Z' }).eq('class_id', x.c2.id);
    await db.client.from('classes').update({ deleted_at: '2025-02-01T00:00:00Z' }).eq('id', x.c2.id);
    const own = await request(app).get('/profile/me').set('Authorization', `Bearer ${tokenFor(x.student)}`);
    const other = db.makeStudent({ school_id: x.student.school_id });
    const profile = await request(app).get('/profile/me').set('Authorization', `Bearer ${tokenFor(other)}`);
    const teacher = db.getTable('profiles').find((p) => p.id === x.teacher.id);
    const teacherDenied = await request(app).get('/profile/me').set('Authorization', `Bearer ${tokenFor(x.teacher)}`);
    expect(own.status).toBe(200);
    expect(own.body.student_id).toBe(x.student.id);
    const afterOrigin = Object.values(own.body.by_subject).flat().find((c) => c.concept_id === x.origin.id);
    expect(afterOrigin.answers).toBe(6);
    expect(afterOrigin).not.toHaveProperty('root_gaps');
    expect(afterOrigin).not.toHaveProperty('prerequisites');
    expect(profile.body.student_id).toBe(other.id);
    expect(teacher.role).toBe('teacher');
    expect(teacherDenied.status).toBe(403);
    expect(JSON.stringify(own.body)).not.toContain('INTERNAL TEACHER NOTE');
  });

  it('flags transitive gap and developing prerequisites up to depth 3 in may_stem_from', async () => {
    const x = setup();
    const depth2 = db.makeConcept({ name: 'Depth 2 Developing', subject: 'Mathematics' });
    const depth3 = db.makeConcept({ name: 'Depth 3 Gap', subject: 'Mathematics' });
    const depth4 = db.makeConcept({ name: 'Depth 4 Too Deep', subject: 'Mathematics' });
    db.addConceptPrerequisite(x.pre.id, depth2.id);
    db.addConceptPrerequisite(depth2.id, depth3.id);
    db.addConceptPrerequisite(depth3.id, depth4.id);

    const d2Qs = Array.from({ length: 6 }, () => db.makeQuestion({ class_id: x.c1.id, teacher_id: x.teacher.id, concept_id: depth2.id }));
    const d3Qs = Array.from({ length: 6 }, () => db.makeQuestion({ class_id: x.c1.id, teacher_id: x.teacher.id, concept_id: depth3.id }));
    const d4Qs = Array.from({ length: 6 }, () => db.makeQuestion({ class_id: x.c1.id, teacher_id: x.teacher.id, concept_id: depth4.id }));
    const quiz = db.makeQuiz({ class_id: x.c1.id, status: 'published', question_ids: [...d2Qs, ...d3Qs, ...d4Qs].map((q) => q.id) });

    for (let attempt = 1; attempt <= 2; attempt++) {
      for (let i = 0; i < 3; i++) {
        const idx = (attempt - 1) * 3 + i;
        const submitted_at = `2025-01-0${attempt + 1}T01:00:0${i}Z`;
        // depth2: 2/3 correct per session -> developing (~0.67)
        db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: d2Qs[idx].id, student_id: x.student.id, attempt_number: attempt, submitted_at, mode: i < 2 ? 'correct' : 'incorrect' });
        // depth3 & depth4: all incorrect -> gap
        db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: d3Qs[idx].id, student_id: x.student.id, attempt_number: attempt, submitted_at, mode: 'incorrect' });
        db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: d4Qs[idx].id, student_id: x.student.id, attempt_number: attempt, submitted_at, mode: 'incorrect' });
      }
    }

    const res = await request(app).get('/profile/me').set('Authorization', `Bearer ${tokenFor(x.student)}`);
    expect(res.status).toBe(200);
    const origin = Object.values(res.body.by_subject).flat().find((c) => c.concept_id === x.origin.id);
    expect(origin.may_stem_from).toEqual([
      { concept_id: x.pre.id, name: 'Prerequisite', level: 'gap', depth: 1 },
      { concept_id: depth2.id, name: 'Depth 2 Developing', level: 'developing', depth: 2 },
      { concept_id: depth3.id, name: 'Depth 3 Gap', level: 'gap', depth: 3 },
    ]);
  });

  it('excludes a student after their class enrollment is removed', async () => {
    const x = setup();
    await db.client.from('class_enrollments').delete().eq('class_id', x.c1.id).eq('student_id', x.student.id);
    const response = await request(app).get(`/insights/${x.c1.id}/students/${x.student.id}/profile`).set('Authorization', `Bearer ${tokenFor(x.teacher)}`);
    expect(response.status).toBe(404);
  });
});
