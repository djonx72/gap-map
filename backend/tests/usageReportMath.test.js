import { describe, expect, it } from 'vitest';
import { summarizeUsage } from '../scripts/usageReportMath.js';

describe('AI usage report estimates', () => {
  it('calculates token cost and cohort average without reading student identifiers', () => {
    const result = summarizeUsage([
      { model: 'gemini-3.8-flash', prompt_tokens: 1_000_000, completion_tokens: 100, thinking_tokens: 100 },
    ], { students: 10, now: new Date('2026-12-31T23:59:59Z') });

    expect(result.totalCostUsd).toBeCloseTo(0.75075, 8);
    expect(result.cohortAverageCostUsd).toBeCloseTo(0.075075, 8);
  });

  it('uses the effective Gemini 3.8 Flash rate for each usage row across the price change', () => {
    const result = summarizeUsage([
      { model: 'gemini-3.8-flash', prompt_tokens: 1_000_000, created_at: '2026-12-31T23:59:59Z' },
      { model: 'gemini-3.8-flash', prompt_tokens: 1_000_000, created_at: '2027-01-01T00:00:00Z' },
    ], { students: 2, now: new Date('2027-01-01T00:00:00Z') });

    expect(result.totalCostUsd).toBeCloseTo(2.25, 8);
    expect(result.cohortAverageCostUsd).toBeCloseTo(1.125, 8);
  });

  it('requires explicit rates for unknown models instead of inventing a cost', () => {
    const result = summarizeUsage([{ model: 'custom-model', prompt_tokens: 10 }], { students: 2 });
    expect(result.totalCostUsd).toBeNull();
    expect(result.cohortAverageCostUsd).toBeNull();
  });

  it('requires a positive cohort count for per-student averages', () => {
    const result = summarizeUsage([{ model: 'gemini-3.8-flash', prompt_tokens: 100 }]);
    expect(result.totalCostUsd).not.toBeNull();
    expect(result.cohortAverageCostUsd).toBeNull();
  });
});
