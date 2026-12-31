import { loadQuizEvents } from '../services/evidence/quizEvidence.js';
import { loadDiagnosticEvents } from '../services/evidence/diagnosticEvidence.js';
import { loadPracticeEvents } from '../services/evidence/practiceEvidence.js';

const adapters = Object.freeze({
  quiz: loadQuizEvents,
  diagnostic: loadDiagnosticEvents,
  practice: loadPracticeEvents,
});
const plannedSources = new Set();

export async function loadEvents({ studentIds, scope = {}, sources = ['quiz'], quizId = null, attemptMode = 'all' }) {
  const uniqueSources = [...new Set(sources || [])];
  const unknown = uniqueSources.filter((source) => !adapters[source] && !plannedSources.has(source));
  if (unknown.length) throw new Error(`Unsupported evidence source: ${unknown.join(', ')}`);
  const batches = await Promise.all(uniqueSources.filter((source) => adapters[source]).map((source) => adapters[source]({
    studentIds, classId: scope.classId ?? null, quizId, attemptMode,
  })));
  return batches.flat();
}
