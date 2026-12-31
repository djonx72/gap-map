/**
 * practiceApi.js — talks to the GapMap backend API for student practice sessions.
 */
import { apiRequest } from './apiClient.js'

export async function getPracticeRecommendations({ accessToken } = {}) {
  return apiRequest('/practice/recommendations', {
    accessToken,
    fallbackError: 'Could not load practice suggestions right now.',
  })
}

export async function startPractice({ accessToken, concept_id }) {
  return apiRequest('/practice/start', {
    method: 'POST',
    accessToken,
    body: { concept_id },
    fallbackError: 'Could not start practice right now.',
  })
}

export async function getPracticeSession({ accessToken, sessionId }) {
  return apiRequest(`/practice/${encodeURIComponent(sessionId)}`, {
    accessToken,
    fallbackError: 'Could not load your practice session right now.',
  })
}

export async function getPracticeHint({ accessToken, sessionId }) {
  return apiRequest(`/practice/${encodeURIComponent(sessionId)}/hint`, {
    method: 'POST',
    accessToken,
    fallbackError: 'Could not load a hint right now.',
  })
}

export async function submitPracticeAnswer({ accessToken, sessionId, step_order, answer }) {
  return apiRequest(`/practice/${encodeURIComponent(sessionId)}/answer`, {
    method: 'POST',
    accessToken,
    body: { step_order, answer },
    fallbackError: 'Could not check your answer right now.',
  })
}

export async function reportPracticeItem({ accessToken, itemId, reason = '' }) {
  return apiRequest(`/practice/items/${encodeURIComponent(itemId)}/report`, {
    method: 'POST',
    accessToken,
    body: { reason },
    fallbackError: 'Could not report this question right now.',
  })
}
