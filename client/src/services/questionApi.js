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
