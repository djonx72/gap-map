/**
 * conceptApi.js — talks to the GapMap backend API for read-only concept graph endpoints.
 */
import { apiRequest } from './apiClient.js'

export async function getConcepts({ accessToken, subject }) {
  return apiRequest(`/concepts?subject=${encodeURIComponent(subject)}`, {
    accessToken,
    fallbackError: 'An unexpected error occurred while loading concepts.',
  })
}
