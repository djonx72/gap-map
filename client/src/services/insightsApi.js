/**
 * insightsApi.js — talks to the GapMap backend API for teacher class insights endpoints.
 */
import { apiRequest } from './apiClient.js'

function buildQuery({ key, quizId, groupBy, attempt } = {}) {
  const params = []
  if (key) params.push(`key=${encodeURIComponent(key)}`)
  if (quizId) params.push(`quizId=${encodeURIComponent(quizId)}`)
  if (groupBy) params.push(`groupBy=${encodeURIComponent(groupBy)}`)
  if (attempt && attempt !== 'latest') params.push(`attempt=${encodeURIComponent(attempt)}`)
  return params.length > 0 ? `?${params.join('&')}` : ''
}

export async function getRoster({ accessToken, classId }) {
  return apiRequest(`/insights/${encodeURIComponent(classId)}/roster`, {
    accessToken,
    fallbackError: 'Could not load class roster.',
  })
}

export async function getDashboard({ accessToken, classId, quizId, groupBy, attempt }) {
  const qs = buildQuery({ quizId, groupBy, attempt })
  return apiRequest(`/insights/${encodeURIComponent(classId)}/dashboard${qs}`, {
    accessToken,
    fallbackError: 'Could not load class insights.',
  })
}

export async function getOverview({ accessToken, classId, quizId, groupBy, attempt }) {
  const qs = buildQuery({ quizId, groupBy, attempt })
  return apiRequest(`/insights/${encodeURIComponent(classId)}/overview${qs}`, {
    accessToken,
    fallbackError: 'Could not load class overview.',
  })
}

export async function getHeatmap({ accessToken, classId, quizId, groupBy, attempt }) {
  const qs = buildQuery({ quizId, groupBy, attempt })
  return apiRequest(`/insights/${encodeURIComponent(classId)}/heatmap${qs}`, {
    accessToken,
    fallbackError: 'Could not load the topic mastery heatmap.',
  })
}

export async function getStudentDetail({ accessToken, classId, studentId, quizId, groupBy, attempt }) {
  const qs = buildQuery({ quizId, groupBy, attempt })
  return apiRequest(
    `/insights/${encodeURIComponent(classId)}/students/${encodeURIComponent(studentId)}${qs}`,
    {
      accessToken,
      fallbackError: 'Could not load student insights.',
    }
  )
}

export async function getTopicDetail({ accessToken, classId, key, quizId, groupBy, attempt }) {
  const qs = buildQuery({ key, quizId, groupBy, attempt })
  return apiRequest(
    `/insights/${encodeURIComponent(classId)}/topic${qs}`,
    {
      accessToken,
      fallbackError: 'Could not load topic insights.',
    }
  )
}

export async function getLatestReport({ accessToken, classId, quizId, groupBy, attempt }) {
  const qs = buildQuery({ quizId, groupBy, attempt })
  return apiRequest(`/insights/${encodeURIComponent(classId)}/report${qs}`, {
    accessToken,
    fallbackError: 'Could not load the saved class report.',
  })
}

export async function generateReport({ accessToken, classId, quizId, groupBy, attempt }) {
  const qs = buildQuery({ quizId, groupBy, attempt })
  return apiRequest(`/insights/${encodeURIComponent(classId)}/report${qs}`, {
    method: 'POST',
    accessToken,
    fallbackError: 'Could not generate the class report right now.',
  })
}

export async function retryFailedAnalyses({ accessToken, classId }) {
  return apiRequest(`/insights/${encodeURIComponent(classId)}/retry-analysis`, {
    method: 'POST',
    accessToken,
    fallbackError: 'Could not retry failed analyses right now.',
  })
}

export async function getConceptSuggestions({ accessToken, classId }) {
  return apiRequest(`/classes/${encodeURIComponent(classId)}/concept-suggestions`, {
    accessToken,
    fallbackError: 'Could not load concept suggestions.',
  })
}

export async function reviewConceptSuggestion({ accessToken, classId, ...body }) {
  return apiRequest(`/classes/${encodeURIComponent(classId)}/concept-suggestions/review`, {
    method: 'POST',
    accessToken,
    body,
    fallbackError: 'Could not save this concept review.',
  })
}
