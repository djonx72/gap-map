/**
 * questionApi.js — talks to the GapMap backend API for question-related endpoints.
 */
import { apiRequest } from './apiClient.js'

export async function createQuestion({
  accessToken,
  class_id,
  topic,
  type,
  difficulty,
  content,
  correct_answer,
  options,
  explanation,
  concept_id,
}) {
  const data = await apiRequest('/questions', {
    method: 'POST',
    accessToken,
    body: {
      class_id,
      topic,
      type,
      difficulty,
      content,
      correct_answer,
      options,
      explanation,
      ...(concept_id ? { concept_id } : {}),
    },
    fallbackError: 'An unexpected error occurred while creating the question.',
  })
  return data.question
}

export async function getClassQuestions({ accessToken, classId }) {
  const data = await apiRequest(`/questions/${encodeURIComponent(classId)}`, {
    accessToken,
    fallbackError: 'An unexpected error occurred while fetching questions.',
  })
  return data.questions
}

export async function updateQuestion({ accessToken, questionId, patch }) {
  const data = await apiRequest(`/questions/${encodeURIComponent(questionId)}`, {
    method: 'PATCH',
    accessToken,
    body: patch,
    fallbackError: 'Could not update the question right now.',
  })
  return data.question
}

export async function deleteQuestion({ accessToken, questionId }) {
  return apiRequest(`/questions/${encodeURIComponent(questionId)}`, {
    method: 'DELETE',
    accessToken,
    fallbackError: 'Could not delete the question right now.',
  })
}

export async function duplicateQuestion({ accessToken, questionId }) {
  const data = await apiRequest(`/questions/${encodeURIComponent(questionId)}/duplicate`, {
    method: 'POST',
    accessToken,
    fallbackError: 'Could not duplicate the question right now.',
  })
  return data.question
}
