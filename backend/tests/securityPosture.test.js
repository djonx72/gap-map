import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { buildTestApp } from './helpers/buildTestApp.js';
import { errorHandler } from '../middleware/errorHandler.js';

describe('Security posture', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  it('sets helmet and Permissions-Policy security headers on responses', async () => {
    const { app } = await buildTestApp();
    const res = await request(app).get('/');

    expect(res.status).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['permissions-policy']).toContain('camera=()');
  });

  it('rejects unlisted Origin without setting Access-Control-Allow-Origin and allows whitelisted Origin', async () => {
    const { app } = await buildTestApp();

    const blocked = await request(app)
      .get('/')
      .set('Origin', 'https://evil-attacker.example');

    expect(blocked.status).toBe(403);
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();

    const allowed = await request(app)
      .get('/')
      .set('Origin', process.env.FRONTEND_URL);

    expect(allowed.status).toBe(200);
    expect(allowed.headers['access-control-allow-origin']).toBe(process.env.FRONTEND_URL);
  });

  it('returns 404 for /api-docs and /api-docs.json when NODE_ENV=production', async () => {
    process.env.NODE_ENV = 'production';
    const { app } = await buildTestApp();

    const docsRes = await request(app).get('/api-docs');
    expect(docsRes.status).toBe(404);

    const specRes = await request(app).get('/api-docs.json');
    expect(specRes.status).toBe(404);
  });

  it('errorHandler never leaks stack traces or raw database error messages in production mode', async () => {
    process.env.NODE_ENV = 'production';

    const testApp = express();
    testApp.get('/boom', (_req, _res, next) => {
      next(new Error('FATAL: relation "public.secrets" does not exist at postgres://internal:5432'));
    });
    testApp.use(errorHandler);

    const res = await request(testApp).get('/boom');

    expect(res.status).toBe(500);
    expect(res.body).not.toHaveProperty('stack');
    expect(res.body.error).toBe('Something went wrong. Please try again.');
    expect(JSON.stringify(res.body)).not.toContain('postgres://');
    expect(JSON.stringify(res.body)).not.toContain('public.secrets');
  });
});
