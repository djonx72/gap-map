/**
 * apiClient.js — centralised HTTP client for all GapMap backend requests.
 *
 * Automatically resolves the current Supabase session Bearer token unless an
 * explicit `accessToken` is supplied (e.g. immediately after signUp), safely
 * parses JSON responses, and throws Errors with `err.status` attached.
 */
import supabase from '../lib/supabaseClient.js'

const API_BASE = import.meta.env.VITE_API_BASE_URL

export async function getAccessToken(explicitToken) {
  if (explicitToken) return explicitToken

  const { data: { session }, error } = await supabase.auth.getSession()
  if (error || !session?.access_token) {
    const err = new Error('Your session has expired. Please sign in again.')
    err.status = 401
    throw err
  }
  return session.access_token
}

export async function apiRequest(
  path,
  {
    method = 'GET',
    body,
    accessToken,
    fallbackError = 'An unexpected error occurred. Please try again.',
  } = {}
) {
  const token = await getAccessToken(accessToken)

  const headers = {
    Authorization: `Bearer ${token}`,
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    const err = new Error(data?.error ?? fallbackError)
    err.status = response.status
    throw err
  }

  return data
}
