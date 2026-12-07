import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { buildTestApp } from './helpers/buildTestApp.js';

describe('Auth routes (/auth)', () => {
  let app;
  let db;
  let tokenFor;

  beforeEach(async () => {
    ({ app, db, tokenFor } = await buildTestApp());
  });

  it('returns 401 when Authorization header is missing', async () => {
    const res = await request(app).post('/auth/create-profile').send({});
    expect(res.status).toBe(401);
  });

  it('returns 401 when token is invalid', async () => {
    const res = await request(app)
      .post('/auth/create-profile')
      .set('Authorization', 'Bearer not-a-valid-token')
      .send({});
    expect(res.status).toBe(401);
  });

  it('returns 401 when Authorization header is malformed', async () => {
    const basicRes = await request(app)
      .post('/auth/create-profile')
      .set('Authorization', 'Basic dXNlcjpwYXNz')
      .send({});
    expect(basicRes.status).toBe(401);

    const emptyBearerRes = await request(app)
      .post('/auth/create-profile')
      .set('Authorization', 'Bearer ')
      .send({});
    expect(emptyBearerRes.status).toBe(401);
  });

  it('rejects disallowed roles (e.g. admin) with 400', async () => {
    const userId = randomUUID();
    db.makeSchool({ school_code: 'WEST-1A' });

    const res = await request(app)
      .post('/auth/create-profile')
      .set('Authorization', `Bearer ${tokenFor(userId)}`)
      .send({
        id: userId,
        full_name: 'Sneaky Admin',
        role: 'admin',
        school_code: 'WEST-1A',
      });

    expect(res.status).toBe(400);
    expect(db.getTable('profiles')).toHaveLength(0);
  });

  it('rejects malformed school_code with 400', async () => {
    const userId = randomUUID();

    const res = await request(app)
      .post('/auth/create-profile')
      .set('Authorization', `Bearer ${tokenFor(userId)}`)
      .send({
        id: userId,
        full_name: 'Ama Osei',
        role: 'student',
        school_code: 'INVALID CODE WITH SPACES & $$$',
      });

    expect(res.status).toBe(400);
  });

  it('rejects unknown school_code with 404', async () => {
    const userId = randomUUID();

    const res = await request(app)
      .post('/auth/create-profile')
      .set('Authorization', `Bearer ${tokenFor(userId)}`)
      .send({
        id: userId,
        full_name: 'Ama Osei',
        role: 'student',
        school_code: 'NO-SUCH-SCHOOL',
      });

    expect(res.status).toBe(404);
    expect(db.getTable('profiles')).toHaveLength(0);
  });

  it('rejects inactive school_code with 404', async () => {
    const userId = randomUUID();
    db.makeSchool({ school_code: 'CLOSED-1', is_active: false });

    const res = await request(app)
      .post('/auth/create-profile')
      .set('Authorization', `Bearer ${tokenFor(userId)}`)
      .send({
        id: userId,
        full_name: 'Ama Osei',
        role: 'teacher',
        school_code: 'CLOSED-1',
      });

    expect(res.status).toBe(404);
    expect(db.getTable('profiles')).toHaveLength(0);
  });

  it('rejects id not matching the authenticated token with 403', async () => {
    const tokenUserId = randomUUID();
    const otherUserId = randomUUID();
    db.makeSchool({ school_code: 'WEST-1A' });

    const res = await request(app)
      .post('/auth/create-profile')
      .set('Authorization', `Bearer ${tokenFor(tokenUserId)}`)
      .send({
        id: otherUserId,
        full_name: 'Impersonator',
        role: 'teacher',
        school_code: 'WEST-1A',
      });

    expect(res.status).toBe(403);
    expect(db.getTable('profiles')).toHaveLength(0);
  });

  it('creates profile and links school_id and school_name from the real school row', async () => {
    const userId = randomUUID();
    const school = db.makeSchool({
      school_name: 'Westbridge Academy',
      school_code: 'WEST-1A',
      is_active: true,
    });

    const res = await request(app)
      .post('/auth/create-profile')
      .set('Authorization', `Bearer ${tokenFor(userId)}`)
      .send({
        id: userId,
        full_name: 'Ms. Amara Osei',
        role: 'teacher',
        school_code: 'west-1a',
      });

    expect(res.status).toBe(201);
    const profiles = db.getTable('profiles');
    expect(profiles).toHaveLength(1);
    expect(profiles[0]).toMatchObject({
      id: userId,
      full_name: 'Ms. Amara Osei',
      role: 'teacher',
      school_id: school.id,
      school_name: 'Westbridge Academy',
    });
  });
});
