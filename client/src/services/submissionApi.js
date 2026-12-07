/**
 * submissionApi.js — talks to the GapMap backend API for student submission endpoints.
 */
import { apiRequest } from './apiClient.js'

/**
 * Submits quiz answers asynchronously (HTTP 202).
 * Returns `{ quiz_id, total, pending }`.
 */
export async function submitQuiz({ accessToken, quiz_id, answers }) {
  return apiRequest('/submissions/quiz', {
    method: 'POST',
    accessToken,
    body: { quiz_id, answers },
    fallbackError: 'An unexpected error occurred while submitting the quiz.',
  })
}

/**
 * Polls analysis progress for a student's quiz submission.
 * Returns `{ total, submitted, done, failed, pending, completed }`.
 */
export async function getSubmissionStatus({ accessToken, quizId }) {
  return apiRequest(`/submissions/status/${encodeURIComponent(quizId)}`, {
    accessToken,
    fallbackError: 'An unexpected error occurred while checking quiz status.',
  })
}

/**
 * Fetches student-safe quiz results in quiz order.
 * Each item includes `status` ('done' | 'pending' | 'failed') and `analysis_available`.
 */
export async function getQuizResults({ accessToken, quizId }) {
  const data = await apiRequest(`/submissions/results/${encodeURIComponent(quizId)}`, {
    accessToken,
    fallbackError: 'An unexpected error occurred while loading quiz results.',
  })
  return data.results
}
