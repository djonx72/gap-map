/**
 * analyticsApi.js — talks to the GapMap backend API for teacher diagnostic endpoints.
 */

export async function getClassAnalytics({ accessToken, classId }) {
  const response = await fetch(
    `${import.meta.env.VITE_API_BASE_URL}/analytics/class/${classId}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  )

  const data = await response.json()

  if (!response.ok) {
    throw new Error(data?.error ?? 'An unexpected error occurred while loading class diagnostics.')
  }

  return data
}

export async function getStudentDrilldown({ accessToken, classId, studentId }) {
  const response = await fetch(
    `${import.meta.env.VITE_API_BASE_URL}/analytics/class/${classId}/student/${studentId}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  )

  const data = await response.json()

  if (!response.ok) {
    throw new Error(data?.error ?? 'An unexpected error occurred while loading student diagnostics.')
  }

  return data
}

export async function getTopicDrilldown({ accessToken, classId, topic }) {
  const params = new URLSearchParams({ topic })
  const response = await fetch(
    `${import.meta.env.VITE_API_BASE_URL}/analytics/class/${classId}/topic?${params.toString()}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  )

  const data = await response.json()

  if (!response.ok) {
    throw new Error(data?.error ?? 'An unexpected error occurred while loading topic diagnostics.')
  }

  return data
}

export async function generateClassSummary({ accessToken, classId }) {
  const response = await fetch(
    `${import.meta.env.VITE_API_BASE_URL}/analytics/class/${classId}/summary`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  )

  const data = await response.json()

  if (!response.ok) {
    throw new Error(data?.error ?? 'An unexpected error occurred while generating the AI summary.')
  }

  return data.summary
}
