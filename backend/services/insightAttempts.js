import { isUsableAnalysis } from './insightsCalculations.js';

// Select one attempt per student and quiz before deduplicating across quizzes.
export function selectInsightAttempts(rows, analyses, mode = 'latest') {
  const analysisById = new Map(analyses.map(row => [row.submission_id, row]));
  const groups = new Map();
  for (const row of rows) {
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
    let number = mode === 'first' ? numbers[0] : numbers.at(-1);
    if (mode === 'best') {
      let best = -1;
      for (const candidate of numbers) {
        const correct = attempts.get(candidate).filter(row => {
          const analysis = analysisById.get(row.id);
          return isUsableAnalysis(analysis) && analysis.is_correct === true;
        }).length;
        if (correct >= best) { best = correct; number = candidate; }
      }
    }
    selected.push(...attempts.get(number));
  }
  return selected;
}
