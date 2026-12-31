import { loadQuizEvents } from '../services/evidence/quizEvidence.js';
import { loadDiagnosticEvents } from '../services/evidence/diagnosticEvidence.js';

const adapters = Object.freeze({
  quiz: loadQuizEvents,
  diagnostic: loadDiagnosticEvents,
});
const plannedSources = new Set(['practice']);

export async function loadEvents({ studentIds, scope = {}, sources = ['quiz'] }) {
  const uniqueSources = [...new Set(sources || [])];
  const unknown = uniqueSources.filter((source) => !adapters[source] && !plannedSources.has(source));
  if (unknown.length) throw new Error(`Unsupported evidence source: ${unknown.join(', ')}`);
  const batches = await Promise.all(uniqueSources.filter((source) => adapters[source]).map((source) => adapters[source]({
    studentIds, classId: scope.classId ?? null, attemptMode: 'all',
  })));
  return batches.flat();
}
