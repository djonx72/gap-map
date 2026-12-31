import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { buildTestApp } from './helpers/buildTestApp.js';

describe('GET /admin/ai-usage', () => {
  const originalKey = process.env.ADMIN_API_KEY;
  let app;

  beforeEach(async () => {
    delete process.env.ADMIN_API_KEY;
    ({ app } = await buildTestApp());
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.ADMIN_API_KEY;
    else process.env.ADMIN_API_KEY = originalKey;
  });

  it('returns 404 when ADMIN_API_KEY is unset', async () => {
    const res = await request(app).get('/admin/ai-usage');
    expect(res.status).toBe(404);
  });

  it('returns 401 when x-admin-key is missing or wrong', async () => {
    process.env.ADMIN_API_KEY = 'super-secret-audit-key';
    const missing = await request(app).get('/admin/ai-usage');
    const wrong = await request(app).get('/admin/ai-usage').set('x-admin-key', 'wrong-key');
    expect(missing.status).toBe(401);
    expect(wrong.status).toBe(401);
  });
});
