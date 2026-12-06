/**
 * submissionApi.js — talks to the GapMap backend API for student quiz & submission endpoints.
 */
import { apiRequest } from './apiClient.js'

export async function getQuizQuestions({ accessToken, classId }) {
  const data = await apiRequest(`/questions/${encodeURIComponent(classId)}/quiz`, {
    accessToken,
    fallbackError: 'An unexpected error occurred while fetching quiz questions.',
  })
  return data.questions
}

export async function submitQuiz({ accessToken, answers }) {
  return apiRequest('/submissions/quiz', {
    method: 'POST',
    accessToken,
    body: { answers },
    fallbackError: 'An unexpected error occurred while submitting the quiz.',
  })
}

export async function getSubmissionStatus({ accessToken, classId }) {
  return apiRequest(`/submissions/status/${encodeURIComponent(classId)}`, {
    accessToken,
    fallbackError: 'An unexpected error occurred while checking quiz status.',
  })
}

export async function getQuizResults({ accessToken, classId }) {
  const data = await apiRequest(`/submissions/results/${encodeURIComponent(classId)}`, {
    accessToken,
    fallbackError: 'An unexpected error occurred while loading quiz results.',
  })
  return data.results
}
