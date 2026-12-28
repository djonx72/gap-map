import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

vi.mock('../middleware/verifyToken.js', () => ({
  verifyToken: (req, res, next) => {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    req.user = { id: authHeader.slice('Bearer '.length) };
    return next();
  },
}));

vi.mock('../controllers/submissionController.js', () => ({
  submitQuiz: (_req, res) => res.status(200).json({ ok: true }),
  getStatus: (_req, res) => res.status(200).json({ ok: true }),
  getResults: (_req, res) => res.status(200).json({ ok: true }),
  getAttempts: (_req, res) => res.status(200).json({ ok: true }),
}));

const { default: submissionRoutes } = await import('../routes/submissions.js');

describe('aiLimiter on POST /submissions/quiz', () => {
  it('keys by authenticated user id so two different users from the same IP do not share the limiter', async () => {
    const app = express();
    app.use(express.json());
    app.use('/submissions', submissionRoutes);

    // Exhaust User A's 15 req / 1 min quota from the same loopback IP
    for (let i = 0; i < 15; i += 1) {
      const res = await request(app)
        .post('/submissions/quiz')
        .set('Authorization', 'Bearer user-a')
        .send({ answers: [] });
      expect(res.status).toBe(200);
    }

    // User A's 16th request is rate-limited
    const blockedA = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', 'Bearer user-a')
      .send({ answers: [] });
    expect(blockedA.status).toBe(429);

    // User B from the exact same IP is NOT blocked by User A's bucket
    const allowedB = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', 'Bearer user-b')
      .send({ answers: [] });
    expect(allowedB.status).toBe(200);
  });
});
