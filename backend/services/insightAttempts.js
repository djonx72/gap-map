import { isUsableAnalysis } from './insightsCalculations.js';

/**
 * Selects quiz attempts per `(student_id, quiz_id)` according to `mode`:
 *   - `'latest'` (default): highest `attempt_number`
 *   - `'first'`: lowest `attempt_number`
 *   - `'best'`: highest count of correct usable analyses; ties break to latest
 *   - `'all'`: internal mode keeping all attempts (for trajectory work)
 *
 * Non-quiz submissions (`quiz_id == null`) are kept per their own group.
 *
 * @param {Array<Object>} rows
 * @param {Array<Object>} [analyses=[]]
 * @param {'latest'|'first'|'best'|'all'} [mode='latest']
 * @returns {Array<Object>}
 */
export function selectInsightAttempts(rows, analyses = [], mode = 'latest') {
  const analysisById = new Map((analyses || []).map((row) => [row.submission_id, row]));
  const groups = new Map();

  for (const row of rows || []) {
    const key = JSON.stringify([row.student_id, row.quiz_id ?? null]);
    if (!groups.has(key)) groups.set(key, new Map());
    const attempts = groups.get(key);
    const number = row.attempt_number ?? 1;
    if (!attempts.has(number)) attempts.set(number, []);
    attempts.get(number).push(row);
  }

  const selected = [];
  for (const attempts of groups.values()) {
    const numbers = [...attempts.keys()].sort((a, b) => a - b);
    if (mode === 'all') {
      for (const n of numbers) {
        selected.push(...attempts.get(n));
      }
      continue;
    }

    let chosen = mode === 'first' ? numbers[0] : numbers.at(-1);
    if (mode === 'best') {
      let bestCorrect = -1;
      for (const candidate of numbers) {
        const correct = attempts.get(candidate).filter((row) => {
          const analysis = analysisById.get(row.id);
          return isUsableAnalysis(analysis) && analysis.is_correct === true;
        }).length;
        // >= breaks ties in favour of the later attempt (numbers are sorted asc)
        if (correct >= bestCorrect) {
          bestCorrect = correct;
          chosen = candidate;
        }
      }
    }

    selected.push(...attempts.get(chosen));
  }

  return selected;
}

export { selectInsightAttempts as selectAttempts };
