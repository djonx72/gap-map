/**
 * insightsApi.js — talks to the GapMap backend API for teacher class insights endpoints.
 *
 * All endpoints are teacher-only and require a Bearer Supabase access token.
 * Throws an Error with the backend's `error` message and attaches `err.status`
 * so pages can handle 404 / 403 / 429 cleanly.
 */

const API_BASE = import.meta.env.VITE_API_BASE_URL

async function parseResponse(response, fallbackMessage) {
  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    const err = new Error(data?.error ?? fallbackMessage)
    err.status = response.status
    throw err
  }

  return data
}

/**
 * getOverview — GET /insights/:classId/overview
 *
 * @param {Object} params
 * @param {string} params.accessToken
 * @param {string} params.classId
 */
export async function getOverview({ accessToken, classId }) {
  const response = await fetch(
    `${API_BASE}/insights/${encodeURIComponent(classId)}/overview`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  )

  return parseResponse(response, 'Could not load class overview.')
}

/**
 * getHeatmap — GET /insights/:classId/heatmap
 *
 * @param {Object} params
 * @param {string} params.accessToken
 * @param {string} params.classId
 */
export async function getHeatmap({ accessToken, classId }) {
  const response = await fetch(
    `${API_BASE}/insights/${encodeURIComponent(classId)}/heatmap`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  )

  return parseResponse(response, 'Could not load the topic mastery heatmap.')
}

/**
 * getStudentDetail — GET /insights/:classId/students/:studentId
 *
 * @param {Object} params
 * @param {string} params.accessToken
 * @param {string} params.classId
 * @param {string} params.studentId
 */
export async function getStudentDetail({ accessToken, classId, studentId }) {
  const response = await fetch(
    `${API_BASE}/insights/${encodeURIComponent(classId)}/students/${encodeURIComponent(studentId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  )

  return parseResponse(response, 'Could not load student insights.')
}

/**
 * getTopicDetail — GET /insights/:classId/topic?key=<encodedKey>
 *
 * @param {Object} params
 * @param {string} params.accessToken
 * @param {string} params.classId
 * @param {string} params.key
 */
export async function getTopicDetail({ accessToken, classId, key }) {
  const response = await fetch(
    `${API_BASE}/insights/${encodeURIComponent(classId)}/topic?key=${encodeURIComponent(key)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  )

  return parseResponse(response, 'Could not load topic insights.')
}

/**
 * generateReport — POST /insights/:classId/report
 *
 * @param {Object} params
 * @param {string} params.accessToken
 * @param {string} params.classId
 */
export async function generateReport({ accessToken, classId }) {
  const response = await fetch(
    `${API_BASE}/insights/${encodeURIComponent(classId)}/report`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  )

  return parseResponse(response, 'Could not generate the class report right now.')
}
