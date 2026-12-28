/**
 * conceptApi.js — talks to the GapMap backend API for read-only concept graph endpoints.
 */
import { apiRequest } from './apiClient.js'

export async function getConcepts({ accessToken, subject, class_level }) {
  const query = new URLSearchParams({ subject })
  if (class_level) query.set('class_level', class_level)
  return apiRequest(`/concepts?${query}`, {
    accessToken,
    fallbackError: 'An unexpected error occurred while loading concepts.',
  })
}

export async function createConcept({ accessToken, class_id, name }) {
  const data = await apiRequest('/concepts', {
    method: 'POST',
    accessToken,
    body: { class_id, name },
    fallbackError: 'An unexpected error occurred while adding the concept.',
  })
  return data.concept
}
