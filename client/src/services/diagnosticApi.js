/**
 * diagnosticApi.js — talks to the GapMap backend API for student prerequisite follow-ups.
 */
import { apiRequest } from './apiClient.js'

export async function getAvailableDiagnostics({ accessToken, quizId }) {
  return apiRequest(`/diagnostics/available?quizId=${encodeURIComponent(quizId)}`, {
    accessToken,
    fallbackError: 'Could not load follow-up questions right now.',
  })
}

export async function startDiagnostic({ accessToken, quiz_id, concept_id }) {
  return apiRequest('/diagnostics/start', {
    method: 'POST',
    accessToken,
    body: { quiz_id, concept_id },
    fallbackError: 'Could not start the follow-up right now.',
  })
}

export async function getDiagnostic({ accessToken, sessionId }) {
  return apiRequest(`/diagnostics/${encodeURIComponent(sessionId)}`, {
    accessToken,
    fallbackError: 'Could not load your follow-up session right now.',
  })
}

export async function answerDiagnostic({ accessToken, sessionId, step_order, answer }) {
  return apiRequest(`/diagnostics/${encodeURIComponent(sessionId)}/answer`, {
    method: 'POST',
    accessToken,
    body: { step_order, answer },
    fallbackError: 'Could not check your answer right now.',
  })
}
