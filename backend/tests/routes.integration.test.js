import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const { mockGetUser, mockFrom, mockAnalyseAnswer } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockFrom: vi.fn(),
  mockAnalyseAnswer: vi.fn(),
}));

vi.mock('../lib/supabaseAdmin.js', () => ({
  default: {
    auth: { getUser: mockGetUser },
    from: mockFrom,
  },
}));

vi.mock('../ai/analyseAnswer.js', () => ({
  analyseAnswer: mockAnalyseAnswer,
}));

import { createApp } from '../app.js';

const VALID_USER_ID = 'a1b2c3d4-e5f6-4890-abcd-ef1234567890';
const VALID_CLASS_ID = 'b2c3d4e5-f6a7-4890-abcd-ef1234567890';

describe('Express routes integration', () => {
  let app;

  beforeEach(() => {
    vi.clearAllMocks();
    app = createApp();
  });

  it('GET / returns health check and security headers', async () => {
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: 'GapMap backend is running', status: 'ok' });
    expect(res.headers['permissions-policy']).toContain('camera=()');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('rejects unauthenticated requests to protected routes with 401 before hitting handlers', async () => {
    const res = await request(app)
      .post('/submissions/quiz')
      .send({ answers: [] });

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'No token provided' });
  });

  it('POST /submissions/quiz enforces verifyToken before aiLimiter and validates payload', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: VALID_USER_ID } },
      error: null,
    });
    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { id: VALID_USER_ID, role: 'student', school_id: 's1', full_name: 'Ama' },
            error: null,
          }),
        }),
      }),
    });

    const res = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', 'Bearer valid-token')
      .send({
        quiz_id: VALID_CLASS_ID,
        answers: [{ question_id: 'not-a-uuid', answer_content: '4' }],
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/valid question ID/i);
    // Standard RateLimit-* headers confirm aiLimiter ran after verifyToken
    expect(res.headers['ratelimit-limit']).toBeDefined();
  });

  it('POST /submissions/quiz forbids teachers with 403', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: VALID_USER_ID } },
      error: null,
    });
    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { id: VALID_USER_ID, role: 'teacher', school_id: 's1', full_name: 'Mr. Kofi' },
            error: null,
          }),
        }),
      }),
    });

    const res = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', 'Bearer teacher-token')
      .send({ answers: [] });

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/Only students/i);
  });

  it('POST /questions rejects invalid class_id UUID with 400', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: VALID_USER_ID } },
      error: null,
    });

    const res = await request(app)
      .post('/questions')
      .set('Authorization', 'Bearer teacher-token')
      .send({
        class_id: 'not-a-uuid',
        topic: 'Fractions',
        type: 'short',
        difficulty: 'easy',
        content: 'What is 1/2?',
        correct_answer: '0.5',
      });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid class ID.' });
  });

  it('GET /insights/:classId/overview rejects students with 403', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: VALID_USER_ID } },
      error: null,
    });
    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { id: VALID_USER_ID, role: 'student', school_id: 's1', full_name: 'Ama' },
            error: null,
          }),
        }),
      }),
    });

    const res = await request(app)
      .get(`/insights/${VALID_CLASS_ID}/overview`)
      .set('Authorization', 'Bearer student-token');

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/Only teachers/i);
  });

  it('POST /auth/create-profile rejects mismatched user id with 403', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: VALID_USER_ID } },
      error: null,
    });

    const res = await request(app)
      .post('/auth/create-profile')
      .set('Authorization', 'Bearer user-token')
      .send({
        id: '99999999-9999-4999-8999-999999999999',
        full_name: 'Spoofed User',
        role: 'student',
        school_code: 'WEST-1A',
      });

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/own account/i);
    // RateLimit headers confirm authLimiter ran after verifyToken
    expect(res.headers['ratelimit-limit']).toBeDefined();
  });

  it('returns 403 (not 500) when CORS rejects an unlisted origin', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await request(app)
      .get('/')
      .set('Origin', 'https://evil-unlisted-origin.example');

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Origin not allowed.');

    warnSpy.mockRestore();
    errSpy.mockRestore();
  });

  it('GET /insights/:classId/dashboard rejects students with 403', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: VALID_USER_ID } },
      error: null,
    });
    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { id: VALID_USER_ID, role: 'student', school_id: 's1', full_name: 'Ama' },
            error: null,
          }),
        }),
      }),
    });

    const res = await request(app)
      .get(`/insights/${VALID_CLASS_ID}/dashboard`)
      .set('Authorization', 'Bearer student-token');

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/Only teachers/i);
  });
});
