import express from 'express';
import cors from 'cors';
import helmet from 'helmet';

import logger from './middleware/logger.js';
import { applySwagger } from './config/swagger.js';
import authRoutes from './routes/auth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { generalLimiter } from './middleware/rateLimiter.js';
import classRoutes from './routes/classes.js';
import questionRoutes from './routes/questions.js';
import insightsRoutes from './routes/insights.js';
import submissionRoutes from './routes/submissions.js';
import quizRoutes from './routes/quizzes.js';
import conceptRoutes from './routes/concepts.js';
import profileRoutes from './routes/profile.js';
import diagnosticsRoutes from './routes/diagnostics.js';
import adminRoutes from './routes/admin.js';
import practiceRoutes from './routes/practice.js';

export function createApp() {
  const app = express();

  // Tell Express it is sitting behind a reverse proxy (Render).
  // Without this, express-rate-limit throws ERR_ERL_UNEXPECTED_X_FORWARDED_FOR
  // and all users share the same rate-limit bucket (the proxy's IP).
  app.set('trust proxy', 1);

  // ── Security headers (must be first) ────────────────────────────────────────
  const isProduction = process.env.NODE_ENV === 'production';

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: isProduction
            ? ["'self'"]
            : ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
          styleSrc: isProduction
            ? ["'self'"]
            : ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https:'],
          connectSrc: [
            "'self'",
            process.env.SUPABASE_URL,
            'https://generativelanguage.googleapis.com',
          ].filter(Boolean),
          frameSrc: ["'none'"],
          objectSrc: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    })
  );

  // ── Permissions-Policy ──────────────────────────────────────────────────────
  app.use((_req, res, next) => {
    res.setHeader(
      'Permissions-Policy',
      [
        'camera=()',
        'microphone=()',
        'geolocation=()',
        'accelerometer=()',
        'gyroscope=()',
        'magnetometer=()',
        'payment=()',
        'usb=()',
        'fullscreen=()',
        'picture-in-picture=()',
        'display-capture=()',
        'interest-cohort=()',
      ].join(', ')
    );
    next();
  });

  // ── CORS ────────────────────────────────────────────────────────────────────
  const allowedOrigins = [
    process.env.FRONTEND_URL,
    'http://localhost:5173',
    'http://localhost:3000',
  ].filter(Boolean);

  app.use(
    cors({
      origin(requestOrigin, callback) {
        if (!requestOrigin) return callback(null, true);

        if (allowedOrigins.includes(requestOrigin)) {
          return callback(null, true);
        }

        console.warn(
          `[CORS] Blocked request from unlisted origin: "${requestOrigin}". ` +
          `Allowed origins: ${allowedOrigins.join(', ')}`
        );
        const err = new Error(`CORS: origin "${requestOrigin}" is not allowed.`);
        err.statusCode = 403;
        err.publicMessage = 'Origin not allowed.';
        return callback(err);
      },
    })
  );

  // Explicit body size limit — prevents large-payload DoS attacks.
  app.use(express.json({ limit: '16kb' }));
  app.use(express.urlencoded({ extended: true, limit: '16kb' }));

  // ── Request / response logging ──────────────────────────────────────────────
  if (process.env.NODE_ENV !== 'test') {
    app.use(logger);
  }

  // ── Swagger UI + JSON spec (development only) ───────────────────────────────
  if (isProduction) {
    const blockSwagger = (_req, res) => res.status(404).json({ error: 'Not found' });
    app.get('/api-docs', blockSwagger);
    app.get('/api-docs.json', blockSwagger);
  } else if (process.env.NODE_ENV !== 'test') {
    console.log('📖  Swagger API docs enabled (development mode)');
    applySwagger(app);
  }

  // ── Health check ────────────────────────────────────────────────────────────
  /**
   * @swagger
   * tags:
   *   name: Health
   *   description: Public service health check
   */
  /**
   * @swagger
   * /:
   *   get:
   *     summary: Health check (public)
   *     description: Public liveness probe. Covered by generalLimiter only.
   *     tags: [Health]
   *     responses:
   *       200:
   *         description: Backend is running.
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 message:
   *                   type: string
   *                   example: GapMap backend is running
   *                 status:
   *                   type: string
   *                   example: ok
   */
  app.get('/', (_req, res) => {
    res.json({ message: 'GapMap backend is running', status: 'ok' });
  });

  // ── Rate limiting ───────────────────────────────────────────────────────────
  app.use(generalLimiter);

  // ── Routes ──────────────────────────────────────────────────────────────────
  // authLimiter is applied inside routes/auth.js AFTER verifyToken so
  // keyByUserOrIp keys by authenticated user ID (school-NAT safe).
  app.use('/auth', authRoutes);
  app.use('/classes', classRoutes);
  app.use('/questions', questionRoutes);
  app.use('/quizzes', quizRoutes);
  app.use('/insights', insightsRoutes);
  app.use('/concepts', conceptRoutes);
  app.use('/profile', profileRoutes);
  app.use('/diagnostics', diagnosticsRoutes);
  app.use('/admin', adminRoutes);
  app.use('/practice', practiceRoutes);
  // aiLimiter is applied inside routes/submissions.js AFTER verifyToken so
  // keyByUserOrIp keys by authenticated user ID rather than falling back to IP.
  app.use('/submissions', submissionRoutes);

  // ── Error handling (must be last) ───────────────────────────────────────────
  app.use(errorHandler);

  return app;
}

const app = createApp();

export default app;
