/**
 * trajectoryApi.js — talks to the GapMap backend API for evidence trajectory endpoints.
 */
import { apiRequest } from './apiClient.js'

function buildQuery(params = {}) {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      sp.set(k, String(v))
    }
  }
  const qs = sp.toString()
  return qs ? `?${qs}` : ''
}

export async function getMyTrajectory({ accessToken, conceptId } = {}) {
  const qs = buildQuery({ conceptId })
  return apiRequest(`/profile/me/trajectory${qs}`, {
    accessToken,
    fallbackError: 'Could not load your progress right now.',
  })
}

export async function getStudentTrajectory({ accessToken, classId, studentId, conceptId } = {}) {
  const qs = buildQuery({ conceptId })
  return apiRequest(
    `/insights/${encodeURIComponent(classId)}/students/${encodeURIComponent(studentId)}/trajectory${qs}`,
    {
      accessToken,
      fallbackError: 'Could not load student progress right now.',
    }
  )
}

export async function getClassTrajectory({ accessToken, classId, conceptId, since } = {}) {
  const qs = buildQuery({ conceptId, since })
  return apiRequest(
    `/insights/${encodeURIComponent(classId)}/trajectory${qs}`,
    {
      accessToken,
      fallbackError: 'Could not load class progress right now.',
    }
  )
}
