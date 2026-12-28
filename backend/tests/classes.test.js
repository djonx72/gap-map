import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { buildTestApp } from './helpers/buildTestApp.js';

describe('Classes routes (/classes)', () => {
  let app;
  let db;
  let tokenFor;

  beforeEach(async () => {
    ({ app, db, tokenFor } = await buildTestApp());
  });

  it('forbids students from POST /classes with 403', async () => {
    const school = db.makeSchool();
    const student = db.makeStudent({ school_id: school.id });

    const res = await request(app)
      .post('/classes')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({ name: 'JHS 1A', subject: 'Maths', class_level: 'jhs_1' });

    expect(res.status).toBe(403);
    expect(db.getTable('classes')).toHaveLength(0);
  });

  it('teacher creates a class and lists only their own classes', async () => {
    const school = db.makeSchool();
    const teacherA = db.makeTeacher({ school_id: school.id, full_name: 'Teacher A' });
    const teacherB = db.makeTeacher({ school_id: school.id, full_name: 'Teacher B' });

    const createRes = await request(app)
      .post('/classes')
      .set('Authorization', `Bearer ${tokenFor(teacherA)}`)
      .send({ name: 'JHS 2A Maths', subject: 'Mathematics', class_level: 'jhs_2' });

    expect(createRes.status).toBe(201);
    expect(createRes.body.class.teacher_id).toBe(teacherA.id);

    db.makeClass({ teacher_id: teacherB.id, school_id: school.id, name: 'Teacher B Class' });

    const listRes = await request(app)
      .get('/classes')
      .set('Authorization', `Bearer ${tokenFor(teacherA)}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.classes).toHaveLength(1);
    expect(listRes.body.classes[0].name).toBe('JHS 2A Maths');
  });

  it('POST /classes/join returns 404 for wrong code and 409 when joining twice', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id, class_code: 'ABC234' });

    const wrongRes = await request(app)
      .post('/classes/join')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({ class_code: 'ZZZ999' });
    expect(wrongRes.status).toBe(404);

    const firstJoin = await request(app)
      .post('/classes/join')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({ class_code: cls.class_code });
    expect(firstJoin.status).toBe(201);

    const secondJoin = await request(app)
      .post('/classes/join')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({ class_code: cls.class_code });
    expect(secondJoin.status).toBe(409);
  });

  it('student cannot join a class from another school and 404 body is byte-identical to nonexistent code', async () => {
    const schoolA = db.makeSchool({ school_code: 'SCH-A' });
    const schoolB = db.makeSchool({ school_code: 'SCH-B' });
    const teacherB = db.makeTeacher({ school_id: schoolB.id });
    const studentA = db.makeStudent({ school_id: schoolA.id });
    const classInB = db.makeClass({
      teacher_id: teacherB.id,
      school_id: schoolB.id,
      class_code: 'BCH234',
    });

    const otherSchoolRes = await request(app)
      .post('/classes/join')
      .set('Authorization', `Bearer ${tokenFor(studentA)}`)
      .send({ class_code: classInB.class_code });

    const nonexistentRes = await request(app)
      .post('/classes/join')
      .set('Authorization', `Bearer ${tokenFor(studentA)}`)
      .send({ class_code: 'NOPE99' });

    expect(otherSchoolRes.status).toBe(404);
    expect(nonexistentRes.status).toBe(404);
    expect(otherSchoolRes.text).toBe(nonexistentRes.text);
  });

  it('forbids teachers from POST /classes/join with 403', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id, class_code: 'TCH234' });

    const res = await request(app)
      .post('/classes/join')
      .set('Authorization', `Bearer ${tokenFor(teacher)}`)
      .send({ class_code: cls.class_code });

    expect(res.status).toBe(403);
  });

  it('GET /classes/:id strips class_code and adds teacher_name for enrolled students; unenrolled gets 404', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id, full_name: 'Mr. Kwame Mensah' });
    const enrolledStudent = db.makeStudent({ school_id: school.id });
    const unenrolledStudent = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({
      teacher_id: teacher.id,
      school_id: school.id,
      class_code: 'SEC456',
    });
    db.enrollStudent(cls.id, enrolledStudent.id);

    const enrolledRes = await request(app)
      .get(`/classes/${cls.id}`)
      .set('Authorization', `Bearer ${tokenFor(enrolledStudent)}`);

    expect(enrolledRes.status).toBe(200);
    expect(enrolledRes.body.class).not.toHaveProperty('class_code');
    expect(enrolledRes.body.class.teacher_name).toBe('Mr. Kwame Mensah');

    const unenrolledRes = await request(app)
      .get(`/classes/${cls.id}`)
      .set('Authorization', `Bearer ${tokenFor(unenrolledStudent)}`);
    expect(unenrolledRes.status).toBe(404);

    // Owning teacher still sees class_code
    const teacherRes = await request(app)
      .get(`/classes/${cls.id}`)
      .set('Authorization', `Bearer ${tokenFor(teacher)}`);
    expect(teacherRes.status).toBe(200);
    expect(teacherRes.body.class.class_code).toBe('SEC456');
  });

  it('GET /classes/school never returns class_code and sets is_enrolled correctly', async () => {
    const schoolA = db.makeSchool({ school_code: 'SCH-A' });
    const schoolB = db.makeSchool({ school_code: 'SCH-B' });
    const teacherA = db.makeTeacher({ school_id: schoolA.id, full_name: 'Ms. Akosua' });
    const teacherB = db.makeTeacher({ school_id: schoolB.id, full_name: 'Mr. Yao' });
    const studentA = db.makeStudent({ school_id: schoolA.id });

    const enrolledClass = db.makeClass({
      teacher_id: teacherA.id,
      school_id: schoolA.id,
      name: 'Enrolled Maths',
      class_code: 'ENR234',
    });
    const openClass = db.makeClass({
      teacher_id: teacherA.id,
      school_id: schoolA.id,
      name: 'Open Science',
      class_code: 'OPN567',
    });
    db.makeClass({
      teacher_id: teacherB.id,
      school_id: schoolB.id,
      name: 'Other School Class',
      class_code: 'OTH892',
    });

    db.enrollStudent(enrolledClass.id, studentA.id);

    const res = await request(app)
      .get('/classes/school')
      .set('Authorization', `Bearer ${tokenFor(studentA)}`);

    expect(res.status).toBe(200);
    expect(res.body.classes).toHaveLength(2);

    for (const c of res.body.classes) {
      expect(c).not.toHaveProperty('class_code');
    }

    const byId = new Map(res.body.classes.map((c) => [c.id, c]));
    expect(byId.get(enrolledClass.id).is_enrolled).toBe(true);
    expect(byId.get(openClass.id).is_enrolled).toBe(false);
    expect(byId.get(enrolledClass.id).teacher_name).toBe('Ms. Akosua');
  });

  it('returns 400 for invalid UUIDs on GET /classes/:id', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });

    const res = await request(app)
      .get('/classes/not-a-uuid')
      .set('Authorization', `Bearer ${tokenFor(teacher)}`);

    expect(res.status).toBe(400);
  });

  it('GET /classes/:id/analyses/health and POST /classes/:id/analyses/retry enforce ownership and report/requeue job counts', async () => {
    const school = db.makeSchool();
    const owner = db.makeTeacher({ school_id: school.id });
    const otherTeacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: owner.id, school_id: school.id });
    db.enrollStudent(cls.id, student.id);

    const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: owner.id, type: 'short' });
    const q2 = db.makeQuestion({ class_id: cls.id, teacher_id: owner.id, type: 'short' });
    const q3 = db.makeQuestion({ class_id: cls.id, teacher_id: owner.id, type: 'short' });
    const quiz = db.makeQuiz({ class_id: cls.id, status: 'published', question_ids: [q1.id, q2.id, q3.id] });

    // Healthy initially
    const initialRes = await request(app)
      .get(`/classes/${cls.id}/analyses/health`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`);
    expect(initialRes.status).toBe(200);
    expect(initialRes.body).toMatchObject({
      counts: { pending: 0, processing: 0, failed: 0 },
      ai: { state: 'ok' },
      last_error: null,
      healthy: true,
    });

    // Non-owner and student forbidden
    expect(
      (await request(app).get(`/classes/${cls.id}/analyses/health`).set('Authorization', `Bearer ${tokenFor(otherTeacher)}`)).status
    ).toBe(403);
    expect(
      (await request(app).get(`/classes/${cls.id}/analyses/health`).set('Authorization', `Bearer ${tokenFor(student)}`)).status
    ).toBe(403);
    expect(
      (await request(app).post(`/classes/${cls.id}/analyses/retry`).set('Authorization', `Bearer ${tokenFor(otherTeacher)}`)).status
    ).toBe(403);
    expect(
      (await request(app).post(`/classes/${cls.id}/analyses/retry`).set('Authorization', `Bearer ${tokenFor(student)}`)).status
    ).toBe(403);

    // Seed pending, processing, failed jobs
    const s1 = db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q1.id, student_id: student.id, mode: 'pending' }).submission;
    const s2 = db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q2.id, student_id: student.id, mode: 'pending' }).submission;
    const s3 = db.makeSubmissionWithAnalysis({ quiz_id: quiz.id, question_id: q3.id, student_id: student.id, mode: 'pending' }).submission;

    db.makeAnalysisJob({ submission_id: s1.id, status: 'pending' });
    db.makeAnalysisJob({ submission_id: s2.id, status: 'processing' });
    db.makeAnalysisJob({ submission_id: s3.id, status: 'failed', last_error: 'rate_limited', updated_at: '2026-12-18T12:00:00.000Z' });

    const unhealthyRes = await request(app)
      .get(`/classes/${cls.id}/analyses/health`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`);
    expect(unhealthyRes.status).toBe(200);
    expect(unhealthyRes.body).toMatchObject({
      counts: { pending: 1, processing: 1, failed: 1 },
      last_error: 'rate_limited',
      healthy: false,
    });

    // Retry resets the 1 failed job back to pending
    const retryRes = await request(app)
      .post(`/classes/${cls.id}/analyses/retry`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`);
    expect(retryRes.status).toBe(200);
    expect(retryRes.body).toEqual({ requeued: 1 });

    const afterRetryRes = await request(app)
      .get(`/classes/${cls.id}/analyses/health`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`);
    expect(afterRetryRes.body.counts).toEqual({ pending: 2, processing: 1, failed: 0 });
  });
});
