/**
 * classApi.js — talks to the GapMap backend API for class-related endpoints.
 */
import { apiRequest } from './apiClient.js'

export async function createClass({ accessToken, name, subject } = {}) {
  const data = await apiRequest('/classes', {
    method: 'POST',
    accessToken,
    body: { name, subject },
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
