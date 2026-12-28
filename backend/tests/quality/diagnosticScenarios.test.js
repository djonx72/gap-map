import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createSession, nextTarget, applyResult, conclude } from '../../services/diagnostics/diagnosticEngine.js';

const scenarios = JSON.parse(readFileSync(new URL('./diagnosticScenarios.json', import.meta.url), 'utf8'));
function runScenario(scenario) {
  const state = createSession({ originConceptId: scenario.origin, prerequisitesOf: scenario.prerequisites });
  const asked = [];
  let target;
  while ((target = nextTarget(state))) {
    asked.push(target.conceptId);
    const verdict = scenario.ungraded?.includes(target.conceptId) ? 'ungraded'
      : scenario.unknown.includes(target.conceptId) ? 'incorrect' : 'correct';
    applyResult(state, target.conceptId, verdict);
  }
  return { state, asked, result: conclude(state) };
}

describe('diagnostic quality scenarios', () => {
  for (const scenario of scenarios) it(scenario.name, () => {
    const { state, asked, result } = runScenario(scenario);
    expect(result.status).toBe(scenario.expectedStatus);
    expect(result.threshold_concept_id).toBe(scenario.expectedThreshold);
    if (scenario.expectedPartial !== undefined) expect(result.partial).toBe(scenario.expectedPartial);
    if (scenario.expectedAlsoShaky) expect(result.also_shaky_ids).toEqual(scenario.expectedAlsoShaky);
    if (scenario.expectedAskCount) expect(asked).toHaveLength(scenario.expectedAskCount);
    expect(new Set(asked).size).toBe(asked.length);
    expect(asked.length).toBeLessThanOrEqual(6);
  });
});

describe('diagnostic properties', () => {
  it('terminates within budget on deterministic random acyclic graphs and round trips', () => {
    let seed = 8128;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 0x100000000);
    for (let sample = 0; sample < 100; sample++) {
      const ids = Array.from({ length: 14 }, (_, i) => `n${i}`);
      const prerequisites = { n0: ids.slice(1, 8) };
      for (let i = 1; i < ids.length; i++) prerequisites[ids[i]] = ids.slice(i + 1).filter(() => rand() < 0.18);
      const state = createSession({ originConceptId: 'n0', prerequisitesOf: prerequisites });
      let target; let count = 0;
      while ((target = nextTarget(state))) {
        applyResult(state, target.conceptId, rand() < 0.45 ? 'incorrect' : 'correct');
        count++;
      }
      expect(count).toBeLessThanOrEqual(6);
      expect(new Set(state.asked).size).toBe(state.asked.length);
      expect(conclude(JSON.parse(JSON.stringify(state)))).toEqual(conclude(state));
    }
  });
  it('guards against cycles', () => {
    const state = createSession({ originConceptId: 'O', prerequisitesOf: { O: ['A'], A: ['O', 'B'], B: ['A'] } });
    let target; let count = 0;
    while ((target = nextTarget(state))) { applyResult(state, target.conceptId, 'incorrect'); count++; }
    expect(count).toBeLessThanOrEqual(6);
    expect(new Set(state.asked).size).toBe(state.asked.length);
  });
});
