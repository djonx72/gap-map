import { readFileSync } from 'node:fs';
import { createSession, nextTarget, applyResult, conclude } from '../services/diagnostics/diagnosticEngine.js';

const scenarios = JSON.parse(readFileSync(new URL('../tests/quality/diagnosticScenarios.json', import.meta.url), 'utf8'));
let failures = 0;
for (const scenario of scenarios) {
  const state = createSession({ originConceptId: scenario.origin, prerequisitesOf: scenario.prerequisites });
  let target;
  while ((target = nextTarget(state))) {
    const verdict = scenario.ungraded?.includes(target.conceptId) ? 'ungraded'
      : scenario.unknown.includes(target.conceptId) ? 'incorrect' : 'correct';
    applyResult(state, target.conceptId, verdict);
  }
  const result = conclude(state);
  const passed = result.status === scenario.expectedStatus && result.threshold_concept_id === scenario.expectedThreshold
    && (scenario.expectedPartial === undefined || result.partial === scenario.expectedPartial)
    && (!scenario.expectedAlsoShaky || JSON.stringify(result.also_shaky_ids) === JSON.stringify(scenario.expectedAlsoShaky));
  console.log(`${passed ? 'PASS' : 'FAIL'} ${scenario.name}`);
  if (!passed) failures++;
}
console.log(`Diagnostic scenarios: ${scenarios.length - failures}/${scenarios.length} passed`);
if (failures) process.exitCode = 1;
