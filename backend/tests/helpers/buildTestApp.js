import { vi } from 'vitest';
import { createFakeDb } from './fakeDb.js';
import { buildPrompt } from '../../ai/buildPrompt.js';
import { parseResponse } from '../../ai/parseResponse.js';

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

  const mock = {
    generateJsonImpl: null,
    generateQuestionsImpl: null,
  };

  const generateJson = vi.fn(async (systemPrompt, userMessage) => {
    if (typeof mock.generateJsonImpl === 'function') {
      return mock.generateJsonImpl(systemPrompt, userMessage);
    }
    if (queuedResponses.length > 0) {
      const next = queuedResponses.shift();
      if (next instanceof Error) throw next;
      return typeof next === 'function'
        ? next(systemPrompt, userMessage)
        : next;
    }
    return handler(systemPrompt, userMessage);
  });

  const analyse = vi.fn(async (input) => {
    const { systemPrompt, userMessage } = buildPrompt(input);
    const raw = await generateJson(systemPrompt, userMessage);
    return parseResponse(raw);
  });

  const generateQuestions = vi.fn(async (input, opts) => {
    if (typeof mock.generateQuestionsImpl === 'function') {
      return mock.generateQuestionsImpl(input, opts);
    }
    throw new Error('not implemented');
  });

  const provider = {
    name: 'mock-gemini',
    analyse,
    generateJson,
    generateQuestions,
  };

  return {
    provider,
    analyse,
    generateJson,
    generateQuestions,
    get generateJsonImpl() {
      return mock.generateJsonImpl;
    },
    set generateJsonImpl(fn) {
      mock.generateJsonImpl = fn;
    },
    get generateQuestionsImpl() {
      return mock.generateQuestionsImpl;
    },
    set generateQuestionsImpl(fn) {
      mock.generateQuestionsImpl = fn;
    },
    get callCount() {
      return generateJson.mock.calls.length;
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
      generateJson.mockClear();
      analyse.mockClear();
      generateQuestions.mockClear();
      mock.generateJsonImpl = null;
      mock.generateQuestionsImpl = null;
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

  vi.doMock('../../ai/providers/index.js', () => ({
    getProvider: () => aiMock.provider,
    getAiHealth: () => ({ state: 'ok', since: null, retryAt: null, consecutiveFailures: 0 }),
    flushAiUsageLog: async () => ({ flushed: 0, dropped: 0 }),
    resetProviderForTests: () => {},
  }));

  const { createApp } = await import('../../app.js');
  const app = createApp();

  return { app, db, tokenFor, aiMock };
}
