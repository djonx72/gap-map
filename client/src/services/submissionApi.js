/**
 * submissionApi.js — talks to the GapMap backend API for student submission endpoints.
 */
import { apiRequest } from './apiClient.js'

/**
 * Submits quiz answers asynchronously (HTTP 202).
 * Returns `{ quiz_id, total, pending }`.
 */
export async function submitQuiz({ accessToken, quiz_id, answers, attempt_number }) {
  const body = { quiz_id, answers }
  if (attempt_number !== undefined && attempt_number !== null) {
    body.attempt_number = attempt_number
  }
  return apiRequest('/submissions/quiz', {
    method: 'POST',
    accessToken,
    body,
    fallbackError: 'An unexpected error occurred while submitting the quiz.',
  })
}

/**
 * Polls analysis progress for a student's quiz submission.
 * Returns `{ total, submitted, done, failed, pending, completed, delayed, ... }`.
 */
export async function getSubmissionStatus({ accessToken, quizId, attempt }) {
  const qs = attempt !== undefined && attempt !== null ? `?attempt=${encodeURIComponent(attempt)}` : ''
  return apiRequest(`/submissions/status/${encodeURIComponent(quizId)}${qs}`, {
    accessToken,
    fallbackError: 'An unexpected error occurred while checking quiz status.',
  })
}

/**
 * Fetches student-safe quiz results in quiz order.
 * Each item includes `status` ('done' | 'pending' | 'failed') and `analysis_available`.
 */
export async function getQuizResults({ accessToken, quizId, attempt }) {
  const qs = attempt !== undefined && attempt !== null ? `?attempt=${encodeURIComponent(attempt)}` : ''
  const data = await apiRequest(`/submissions/results/${encodeURIComponent(quizId)}${qs}`, {
    accessToken,
    fallbackError: 'An unexpected error occurred while loading quiz results.',
  })
  return data.results
}

/**
 * Lists the authenticated student's attempts and analysis totals for a quiz.
 * Returns `{ attempts: [{ attempt_number, submitted_at, total, analysed, pending, failed, correct, score }] }`.
 */
export async function getQuizAttempts({ accessToken, quizId }) {
  const data = await apiRequest(`/submissions/attempts/${encodeURIComponent(quizId)}`, {
    accessToken,
    fallbackError: 'An unexpected error occurred while loading quiz attempts.',
  })
  return Array.isArray(data?.attempts) ? data.attempts : []
}
