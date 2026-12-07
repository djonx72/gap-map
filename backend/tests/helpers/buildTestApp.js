import { vi } from 'vitest';
import { createFakeDb } from './fakeDb.js';

const DEFAULT_ANSWER_RESPONSE = JSON.stringify({
  is_correct: true,
  root_gap: null,
  explanation: 'Well done! Your answer is right.',
  next_step: 'Try a harder problem on this topic.',
  teacher_report: 'PRIVATE TEACHER REPORT: Student demonstrated clear understanding.',
  confidence_score: 0.92,
});

function createAiMock() {
  let handler = async () => DEFAULT_ANSWER_RESPONSE;
  const queuedResponses = [];

  const callGemini = vi.fn(async (systemPrompt, userMessage, options) => {
    if (queuedResponses.length > 0) {
      const next = queuedResponses.shift();
      if (next instanceof Error) throw next;
      return typeof next === 'function'
        ? next(systemPrompt, userMessage, options)
        : next;
    }
    return handler(systemPrompt, userMessage, options);
  });

  return {
    callGemini,
    get callCount() {
      return callGemini.mock.calls.length;
    },
    setResponse(responseOrFn) {
      handler =
        typeof responseOrFn === 'function'
          ? responseOrFn
          : async () => responseOrFn;
    },
    enqueueResponse(responseOrError) {
      queuedResponses.push(responseOrError);
    },
    setError(err) {
      handler = async () => {
        throw err;
      };
    },
    reset() {
      callGemini.mockClear();
      queuedResponses.length = 0;
      handler = async () => DEFAULT_ANSWER_RESPONSE;
    },
  };
}

export function tokenFor(userOrId) {
  const id = typeof userOrId === 'string' ? userOrId : userOrId.id;
  return `token:${id}`;
}

/**
 * Builds a completely isolated Express app instance with fresh rate-limiter
 * stores, a fresh in-memory fakeDb, and a controllable Gemini mock.
 */
export async function buildTestApp() {
  vi.resetModules();

  const db = createFakeDb();
  const aiMock = createAiMock();

  vi.doMock('../../lib/supabaseAdmin.js', () => ({
    default: db.client,
  }));

  vi.doMock('../../config/supabase.js', () => ({
    default: db.client,
    supabaseAdmin: db.client,
  }));

  vi.doMock('../../ai/geminiClient.js', () => ({
    callGemini: aiMock.callGemini,
  }));

  const { createApp } = await import('../../app.js');
  const app = createApp();

  return { app, db, tokenFor, aiMock };
}
