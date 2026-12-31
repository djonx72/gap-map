import { describe, it, expect } from 'vitest';
import { createGuardedProvider } from '../ai/guard/aiGuard.js';
import { AiUnavailableError } from '../ai/guard/aiErrors.js';
import {
  AI_BREAKER_THRESHOLD,
  AI_BREAKER_OPEN_MS,
  AI_BREAKER_MAX_OPEN_MS,
} from '../config/engineConstants.js';

describe('10-minute AI outage simulation', () => {
  it('opens breaker on repeated 5xx, doubles open window up to max, probes once, and recovers cleanly', async () => {
    let nowMs = 1_700_000_000_000;
    let healthy = false;
    let providerCalls = 0;

    const fakeProvider = {
      name: 'sim-gemini',
      async generateJson() {
        providerCalls += 1;
        if (!healthy) {
          const err = new Error('AI service error (status 503)');
          err.status = 503;
          err.retryable = true;
          throw err;
        }
        return '{"ok":true}';
      },
    };

    const guarded = createGuardedProvider(fakeProvider, {
      capacity: 600,
      interactiveReserve: 0.2,
      interactiveMaxWaitMs: 500,
      breakerThreshold: AI_BREAKER_THRESHOLD,
      breakerOpenMs: AI_BREAKER_OPEN_MS,
      breakerMaxOpenMs: AI_BREAKER_MAX_OPEN_MS,
      usageLogEnabled: false,
      now: () => nowMs,
      sleep: async (ms) => {
        nowMs += ms;
      },
      logger: { warn: () => {}, error: () => {} },
    });

    // 1. Trigger consecutive 5xx failures until breaker opens
    for (let i = 0; i < AI_BREAKER_THRESHOLD; i++) {
      await expect(
        guarded.generateJson('sys', 'usr', { priority: 'interactive', feature: 'sim' })
      ).rejects.toThrow(/503/);
    }
    expect(guarded.getHealth().state).toBe('open');
    expect(providerCalls).toBe(AI_BREAKER_THRESHOLD);

    // 2. While open, interactive calls fail fast with AiUnavailableError without hitting provider
    await expect(
      guarded.generateJson('sys', 'usr', { priority: 'interactive', feature: 'sim' })
    ).rejects.toBeInstanceOf(AiUnavailableError);
    expect(providerCalls).toBe(AI_BREAKER_THRESHOLD);

    // 3. Advance past first open window (60s) -> single probe fails -> reopens with doubled window (120s)
    nowMs += AI_BREAKER_OPEN_MS + 1;
    await expect(
      guarded.generateJson('sys', 'usr', { priority: 'interactive', feature: 'sim' })
    ).rejects.toThrow(/503/);
    expect(providerCalls).toBe(AI_BREAKER_THRESHOLD + 1);
    expect(guarded.getHealth().state).toBe('open');
    expect(guarded.getPauseUntilMs() - nowMs).toBe(Math.min(AI_BREAKER_OPEN_MS * 2, AI_BREAKER_MAX_OPEN_MS));

    // 4. Advance across remaining outage to 10 minutes total, provider recovers
    nowMs += 9 * 60 * 1000;
    healthy = true;
    const recovered = await guarded.generateJson('sys', 'usr', { priority: 'interactive', feature: 'sim' });
    expect(recovered).toBe('{"ok":true}');
    expect(guarded.getHealth().state).toBe('ok');
    expect(guarded.getHealth().consecutiveFailures).toBe(0);
  });
});
