/**
 * insightsApi.js — talks to the GapMap backend API for teacher class insights endpoints.
 */
import { apiRequest } from './apiClient.js'

export async function getDashboard({ accessToken, classId }) {
  return apiRequest(`/insights/${encodeURIComponent(classId)}/dashboard`, {
    accessToken,
    fallbackError: 'Could not load class insights.',
  })
}

export async function getOverview({ accessToken, classId }) {
  return apiRequest(`/insights/${encodeURIComponent(classId)}/overview`, {
    accessToken,
    fallbackError: 'Could not load class overview.',
  })
}

export async function getHeatmap({ accessToken, classId }) {
  return apiRequest(`/insights/${encodeURIComponent(classId)}/heatmap`, {
    accessToken,
    fallbackError: 'Could not load the topic mastery heatmap.',
  })
}

export async function getStudentDetail({ accessToken, classId, studentId }) {
  return apiRequest(
    `/insights/${encodeURIComponent(classId)}/students/${encodeURIComponent(studentId)}`,
    {
      accessToken,
      fallbackError: 'Could not load student insights.',
    }
  )
}

export async function getTopicDetail({ accessToken, classId, key }) {
  return apiRequest(
    `/insights/${encodeURIComponent(classId)}/topic?key=${encodeURIComponent(key)}`,
    {
      accessToken,
      fallbackError: 'Could not load topic insights.',
    }
  )
}

export async function generateReport({ accessToken, classId }) {
  return apiRequest(`/insights/${encodeURIComponent(classId)}/report`, {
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
