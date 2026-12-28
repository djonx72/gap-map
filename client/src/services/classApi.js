/**
 * classApi.js — talks to the GapMap backend API for class-related endpoints.
 */
import { apiRequest } from './apiClient.js'

export async function createClass({ accessToken, name, subject, class_level } = {}) {
  const data = await apiRequest('/classes', {
    method: 'POST',
    accessToken,
    body: { name, subject, class_level },
    fallbackError: 'An unexpected error occurred while creating the class.',
  })
  return data.class
}

export async function getTeacherClasses({ accessToken } = {}) {
  const data = await apiRequest('/classes', {
    accessToken,
    fallbackError: 'An unexpected error occurred while fetching classes.',
  })
  return data.classes
}

export async function getClassById({ accessToken, classId }) {
  const data = await apiRequest(`/classes/${encodeURIComponent(classId)}`, {
    accessToken,
    fallbackError: 'An unexpected error occurred while fetching the class.',
  })
  return data.class
}

export async function getSchoolClasses({ accessToken } = {}) {
  const data = await apiRequest('/classes/school', {
    accessToken,
    fallbackError: 'An unexpected error occurred while fetching school classes.',
  })
  return data.classes
}

export async function joinClass({ accessToken, class_code }) {
  return apiRequest('/classes/join', {
    method: 'POST',
    accessToken,
    body: { class_code },
    fallbackError: 'An unexpected error occurred while joining the class.',
  })
}

export async function updateClass({ accessToken, classId, name, subject, class_level }) {
  const body = {}
  if (name !== undefined) body.name = name
  if (subject !== undefined) body.subject = subject
  if (class_level !== undefined) body.class_level = class_level
  const data = await apiRequest(`/classes/${encodeURIComponent(classId)}`, {
    method: 'PATCH',
    accessToken,
    body,
    fallbackError: 'Could not update the class right now.',
  })
  return data.class
}

export async function deleteClass({ accessToken, classId }) {
  return apiRequest(`/classes/${encodeURIComponent(classId)}`, {
    method: 'DELETE',
    accessToken,
    fallbackError: 'Could not delete the class right now.',
  })
}

export async function removeStudent({ accessToken, classId, studentId }) {
  return apiRequest(
    `/classes/${encodeURIComponent(classId)}/students/${encodeURIComponent(studentId)}`,
    {
      method: 'DELETE',
      accessToken,
      fallbackError: 'Could not remove the student right now.',
    }
  )
}

export async function getClassAnalysisHealth({ accessToken, classId }) {
  return apiRequest(`/classes/${encodeURIComponent(classId)}/analyses/health`, {
    accessToken,
    fallbackError: 'Could not load system health right now.',
  })
}

export async function retryClassAnalyses({ accessToken, classId }) {
  return apiRequest(`/classes/${encodeURIComponent(classId)}/analyses/retry`, {
    method: 'POST',
    accessToken,
    fallbackError: 'Could not retry failed analyses right now.',
  })
}
