/**
 * profileApi.js — talks to the GapMap backend API for derived knowledge profiles.
 */
import { apiRequest } from './apiClient.js'

export async function getMyProfile({ accessToken } = {}) {
  return apiRequest('/profile/me', {
    accessToken,
    fallbackError: 'Could not load your profile right now.',
  })
}

export async function getClassStudentProfile({ accessToken, classId, studentId }) {
  return apiRequest(
    `/insights/${encodeURIComponent(classId)}/students/${encodeURIComponent(studentId)}/profile`,
    {
      accessToken,
      fallbackError: 'Could not load this student profile right now.',
    }
  )
}
