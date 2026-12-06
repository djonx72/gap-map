import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { callGemini } from '../ai/geminiClient.js';

describe('geminiClient.callGemini', () => {
  const originalEnv = process.env.GEMINI_API_KEY;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    process.env.GEMINI_API_KEY = originalEnv;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('sends API key via x-goog-api-key header and returns candidate text', async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '{"is_correct":true}' }] } }],
      }),
    });

    const result = await callGemini('sys', 'user', { baseDelayMs: 1 });

    expect(result).toBe('{"is_correct":true}');
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const [url, options] = globalThis.fetch.mock.calls[0];
    expect(url).not.toContain('test-gemini-key');
    expect(options.headers['x-goog-api-key']).toBe('test-gemini-key');
  });

  it('retries on transient 503/429 responses and succeeds on subsequent attempt', async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503, text: async () => 'overloaded' })
      .mockResolvedValueOnce({ ok: false, status: 429, text: async () => 'rate limited' })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
        }),
      });

    const result = await callGemini('sys', 'user', { maxRetries: 2, baseDelayMs: 1 });

    expect(result).toBe('{"ok":true}');
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
  });

  it('does not retry on non-retryable 401 errors', async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 401,
      text: async () => 'unauthorized',
    });

    await expect(
      callGemini('sys', 'user', { maxRetries: 2, baseDelayMs: 1 })
    ).rejects.toThrow('Gemini API error: 401');
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });
});
