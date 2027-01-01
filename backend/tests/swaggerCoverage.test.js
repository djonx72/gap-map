import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import { swaggerSpec } from '../config/swagger.js';
import authRouter, { ROUTE_MANIFEST as AUTH_MANIFEST } from '../routes/auth.js';
import classesRouter, { ROUTE_MANIFEST as CLASSES_MANIFEST } from '../routes/classes.js';
import questionsRouter, { ROUTE_MANIFEST as QUESTIONS_MANIFEST } from '../routes/questions.js';
import quizzesRouter, { ROUTE_MANIFEST as QUIZZES_MANIFEST } from '../routes/quizzes.js';
import submissionsRouter, { ROUTE_MANIFEST as SUBMISSIONS_MANIFEST } from '../routes/submissions.js';
import insightsRouter, { ROUTE_MANIFEST as INSIGHTS_MANIFEST } from '../routes/insights.js';
import conceptsRouter, { ROUTE_MANIFEST as CONCEPTS_MANIFEST } from '../routes/concepts.js';
import adminRouter, { ROUTE_MANIFEST as ADMIN_MANIFEST } from '../routes/admin.js';
import diagnosticsRouter, { ROUTE_MANIFEST as DIAGNOSTICS_MANIFEST } from '../routes/diagnostics.js';
import practiceRouter, { ROUTE_MANIFEST as PRACTICE_MANIFEST } from '../routes/practice.js';
import profileRouter, { ROUTE_MANIFEST as PROFILE_MANIFEST } from '../routes/profile.js';
import { createApp } from '../app.js';

const ROUTERS = [
  { prefix: '/auth', tag: 'Auth', router: authRouter, manifest: AUTH_MANIFEST },
  { prefix: '/classes', tag: 'Classes', router: classesRouter, manifest: CLASSES_MANIFEST },
  { prefix: '/questions', tag: 'Questions', router: questionsRouter, manifest: QUESTIONS_MANIFEST },
  { prefix: '/quizzes', tag: 'Quizzes', router: quizzesRouter, manifest: QUIZZES_MANIFEST },
  { prefix: '/submissions', tag: 'Submissions', router: submissionsRouter, manifest: SUBMISSIONS_MANIFEST },
  { prefix: '/insights', tag: 'Insights', router: insightsRouter, manifest: INSIGHTS_MANIFEST },
  { prefix: '/concepts', tag: 'Concepts', router: conceptsRouter, manifest: CONCEPTS_MANIFEST },
  { prefix: '/profile', tag: 'Profile', router: profileRouter, manifest: PROFILE_MANIFEST },
  { prefix: '/diagnostics', tag: 'Diagnostics', router: diagnosticsRouter, manifest: DIAGNOSTICS_MANIFEST },
  { prefix: '/practice', tag: 'Practice', router: practiceRouter, manifest: PRACTICE_MANIFEST },
  { prefix: '/admin', tag: 'Admin', router: adminRouter, manifest: ADMIN_MANIFEST, securityScheme: 'AdminApiKey' },
];

/**
 * Extracts `{ method, path }` entries directly from an Express 5 Router's `stack`
 * without relying on Express 4's `_router` or `layer.regexp`.
 */
function extractRouterStackEntries(router) {
  const entries = [];
  for (const layer of router.stack || []) {
    if (!layer.route) continue;
    const paths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
    const methods = Object.keys(layer.route.methods || {}).filter((m) => layer.route.methods[m]);
    for (const p of paths) {
      for (const m of methods) {
        entries.push({ method: m.toLowerCase(), path: p });
      }
    }
  }
  return entries.sort((a, b) => `${a.method} ${a.path}`.localeCompare(`${b.method} ${b.path}`));
}

function toOpenApiPath(prefix, subPath) {
  const combined = subPath === '/' ? prefix : `${prefix}${subPath}`;
  return combined.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}

describe('Swagger / OpenAPI documentation coverage', () => {
  const originalEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalEnv;
  });

  it('cross-checks every router stack against its exported ROUTE_MANIFEST', () => {
    for (const { prefix, router, manifest } of ROUTERS) {
      const fromStack = extractRouterStackEntries(router);
      const fromManifest = [...manifest]
        .map((e) => ({ method: e.method.toLowerCase(), path: e.path }))
        .sort((a, b) => `${a.method} ${a.path}`.localeCompare(`${b.method} ${b.path}`));

      expect(fromManifest, `ROUTE_MANIFEST mismatch for router ${prefix}`).toEqual(fromStack);
    }
  });

  it('documents every registered route in swaggerSpec with tag, summary, description, responses, and security scheme', () => {
    // Public health check
    expect(swaggerSpec.paths['/']?.get).toBeDefined();
    expect(swaggerSpec.paths['/'].get.tags).toEqual(['Health']);

    for (const { prefix, tag, manifest, securityScheme = 'BearerAuth' } of ROUTERS) {
      for (const entry of manifest) {
        const openApiPath = toOpenApiPath(prefix, entry.path);
        const op = swaggerSpec.paths?.[openApiPath]?.[entry.method.toLowerCase()];

        expect(
          op,
          `Missing @swagger documentation for ${entry.method.toUpperCase()} ${openApiPath}`
        ).toBeDefined();
        expect(op.summary, `Missing summary on ${entry.method.toUpperCase()} ${openApiPath}`).toBeTruthy();
        expect(op.description, `Missing description on ${entry.method.toUpperCase()} ${openApiPath}`).toBeTruthy();
        expect(op.tags, `Wrong tag on ${entry.method.toUpperCase()} ${openApiPath}`).toEqual([tag]);
        expect(op.security, `Missing ${securityScheme} security on ${entry.method.toUpperCase()} ${openApiPath}`).toEqual([
          { [securityScheme]: [] },
        ]);
        expect(Object.keys(op.responses || {}).length).toBeGreaterThan(0);
      }
    }
  });

  it('defines all required shared schemas in swaggerSpec.components.schemas', () => {
    const schemas = swaggerSpec.components?.schemas || {};
    const required = [
      'ErrorResponse',
      'SuccessMessage',
      'Class',
      'Quiz',
      'Question',
      'QuizQuestionForTaking',
      'Concept',
      'Overview',
      'Heatmap',
      'StudentDetail',
      'TopicDetail',
      'Report',
      'Roster',
      'SubmissionAccepted',
      'SubmissionStatus',
      'SubmissionResultItem',
    ];
    for (const name of required) {
      expect(schemas[name], `Missing shared schema: ${name}`).toBeDefined();
    }
  });

  it('states on every student endpoint that correct_answer, explanation, and teacher_report are never returned', () => {
    const studentOps = [
      ['get', '/questions/{classId}/quiz'],
      ['get', '/quizzes/{id}/take'],
      ['post', '/submissions/quiz'],
      ['get', '/submissions/status/{quizId}'],
      ['get', '/submissions/results/{quizId}'],
    ];
    for (const [method, p] of studentOps) {
      const desc = swaggerSpec.paths[p][method].description || '';
      expect(desc, `${method.toUpperCase()} ${p} missing correct_answer note`).toContain('correct_answer');
      expect(desc, `${method.toUpperCase()} ${p} missing explanation note`).toContain('explanation');
      expect(desc, `${method.toUpperCase()} ${p} missing teacher_report note`).toContain('teacher_report');
    }
  });

  it('serves /api-docs UI and /api-docs.json with all tags in development mode', async () => {
    process.env.NODE_ENV = 'development';
    const devApp = createApp();

    const jsonRes = await request(devApp).get('/api-docs.json');
    expect(jsonRes.status).toBe(200);
    const tagNames = (jsonRes.body.tags || []).map((t) => t.name);
    for (const expectedTag of ['Health', 'Auth', 'Classes', 'Questions', 'Quizzes', 'Submissions', 'Insights', 'Concepts', 'Profile', 'Diagnostics', 'Practice', 'Admin']) {
      expect(tagNames).toContain(expectedTag);
    }

    const uiRes = await request(devApp).get('/api-docs/');
    expect(uiRes.status).toBe(200);
    expect(uiRes.text).toContain('GapMap API Docs');
  });
});
