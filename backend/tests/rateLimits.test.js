import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { buildTestApp } from './helpers/buildTestApp.js';

describe('Rate limiters', () => {
  let app;
  let db;
  let tokenFor;

  beforeEach(async () => {
    ({ app, db, tokenFor } = await buildTestApp());
  });

  it('authLimiter returns 429 on the 16th POST /auth/create-profile call (configured max=15)', async () => {
    const userId = randomUUID();
    const auth = `Bearer ${tokenFor(userId)}`;

    for (let i = 0; i < 15; i += 1) {
      const res = await request(app)
        .post('/auth/create-profile')
        .set('Authorization', auth)
        .send({});
      expect(res.status).not.toBe(429);
    }

    const limited = await request(app)
      .post('/auth/create-profile')
      .set('Authorization', auth)
      .send({});
    expect(limited.status).toBe(429);
  });

  it('writeLimiter returns 429 on the 31st POST /classes and does NOT share buckets across users on the same IP', async () => {
    const school = db.makeSchool();
    const teacherA = db.makeTeacher({ school_id: school.id });
    const teacherB = db.makeTeacher({ school_id: school.id });

    for (let i = 0; i < 30; i += 1) {
      const res = await request(app)
        .post('/classes')
        .set('Authorization', `Bearer ${tokenFor(teacherA)}`)
        .send({ name: `Class ${i}`, subject: 'Maths', class_level: 'jhs_1' });
      expect(res.status).toBe(201);
    }

    const blockedA = await request(app)
      .post('/classes')
      .set('Authorization', `Bearer ${tokenFor(teacherA)}`)
      .send({ name: 'Class 31', subject: 'Maths', class_level: 'jhs_1' });
    expect(blockedA.status).toBe(429);

    // User B from the same loopback IP still succeeds
    const allowedB = await request(app)
      .post('/classes')
      .set('Authorization', `Bearer ${tokenFor(teacherB)}`)
      .send({ name: 'Teacher B Class', subject: 'Science', class_level: 'jhs_1' });
    expect(allowedB.status).toBe(201);
  });

  it('aiLimiter returns 429 on the 16th POST /submissions/quiz call (configured max=15)', async () => {
    const school = db.makeSchool();
    const student = db.makeStudent({ school_id: school.id });
    const auth = `Bearer ${tokenFor(student)}`;

    for (let i = 0; i < 15; i += 1) {
      const res = await request(app)
        .post('/submissions/quiz')
        .set('Authorization', auth)
        .send({ answers: [] });
      expect(res.status).not.toBe(429);
    }

    const limited = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', auth)
      .send({ answers: [] });
    expect(limited.status).toBe(429);
  });

  it('reportLimiter returns 429 on the 6th POST /insights/:classId/report call (configured max=5)', async () => {
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id });
    const auth = `Bearer ${tokenFor(teacher)}`;

    for (let i = 0; i < 5; i += 1) {
      const res = await request(app)
        .post(`/insights/${cls.id}/report`)
        .set('Authorization', auth);
      expect(res.status).toBe(200);
    }

    const limited = await request(app)
      .post(`/insights/${cls.id}/report`)
      .set('Authorization', auth);
    expect(limited.status).toBe(429);
  });

  it('generalLimiter returns 429 after 1500 requests (configured max=1500)', async () => {
    // Send 1500 requests in batches of 50 to keep test runtime fast
    for (let batch = 0; batch < 30; batch += 1) {
      const responses = await Promise.all(
        Array.from({ length: 50 }, () => request(app).get('/classes'))
      );
      for (const r of responses) {
        expect(r.status).not.toBe(429);
      }
    }

    const limited = await request(app).get('/classes');
    expect(limited.status).toBe(429);
  }, 15000);
});
