/**
 * quizApi.js — talks to the GapMap backend API for quiz endpoints.
 */
import { apiRequest } from './apiClient.js'

export async function listQuizzes({ accessToken, classId }) {
  const data = await apiRequest(`/quizzes?classId=${encodeURIComponent(classId)}`, {
    accessToken,
    fallbackError: 'An unexpected error occurred while loading quizzes.',
  })
  return data.quizzes
}

export async function createQuiz({ accessToken, class_id, title, due_at = null }) {
  const data = await apiRequest('/quizzes', {
    method: 'POST',
    accessToken,
    body: { class_id, title, due_at },
    fallbackError: 'An unexpected error occurred while creating the quiz.',
  })
  return data.quiz
}

export async function getQuiz({ accessToken, quizId }) {
  const data = await apiRequest(`/quizzes/${encodeURIComponent(quizId)}`, {
    accessToken,
    fallbackError: 'An unexpected error occurred while loading the quiz.',
  })
  return data.quiz
}

export async function updateQuiz({
  accessToken,
  quizId,
  title,
  due_at,
  status,
  max_attempts,
  show_correct_after,
  followups_enabled,
}) {
  const body = {}
  if (title !== undefined) body.title = title
  if (due_at !== undefined) body.due_at = due_at
  if (status !== undefined) body.status = status
  if (max_attempts !== undefined) body.max_attempts = max_attempts
  if (show_correct_after !== undefined) body.show_correct_after = show_correct_after
  if (followups_enabled !== undefined) body.followups_enabled = followups_enabled

  const data = await apiRequest(`/quizzes/${encodeURIComponent(quizId)}`, {
    method: 'PATCH',
    accessToken,
    body,
    fallbackError: 'An unexpected error occurred while updating the quiz.',
  })
  return data.quiz
}

export async function addQuestionToQuiz({ accessToken, quizId, question_id }) {
  const data = await apiRequest(`/quizzes/${encodeURIComponent(quizId)}/questions`, {
    method: 'POST',
    accessToken,
    body: { question_id },
    fallbackError: 'An unexpected error occurred while adding the question.',
  })
  return data.quiz_question
}

export async function removeQuestionFromQuiz({ accessToken, quizId, questionId }) {
  return apiRequest(
    `/quizzes/${encodeURIComponent(quizId)}/questions/${encodeURIComponent(questionId)}`,
    {
      method: 'DELETE',
      accessToken,
      fallbackError: 'An unexpected error occurred while removing the question.',
    }
  )
}

export async function takeQuiz({ accessToken, quizId }) {
  return apiRequest(`/quizzes/${encodeURIComponent(quizId)}/take`, {
    accessToken,
    fallbackError: 'An unexpected error occurred while loading the quiz.',
  })
}

export async function deleteQuiz({ accessToken, quizId }) {
  return apiRequest(`/quizzes/${encodeURIComponent(quizId)}`, {
    method: 'DELETE',
    accessToken,
    fallbackError: 'Could not delete the quiz right now.',
  })
}
