/**
 * authApi.js — talks exclusively to the GapMap backend API.
 *
 * Supabase Auth calls (signUp, signInWithPassword, etc.) stay in page/context code.
 */
import { apiRequest } from './apiClient.js'

export async function createProfile({ accessToken, id, full_name, role, school_code }) {
  return apiRequest('/auth/create-profile', {
    method: 'POST',
    accessToken,
    body: { id, full_name, role, school_code },
    fallbackError: 'An unexpected error occurred. Please try again.',
  })
}
