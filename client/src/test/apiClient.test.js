import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { mockGetSession } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
}))

vi.mock('../lib/supabaseClient.js', () => ({
  default: {
    auth: { getSession: mockGetSession },
  },
}))

import { apiRequest } from '../services/apiClient.js'

describe('apiClient.apiRequest', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('attaches session Bearer token automatically and parses JSON', async () => {
    mockGetSession.mockResolvedValueOnce({
      data: { session: { access_token: 'session-jwt' } },
      error: null,
    })
    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ classes: [{ id: 'c1' }] }),
    })

    const data = await apiRequest('/classes')

    expect(data).toEqual({ classes: [{ id: 'c1' }] })
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/classes'),
      expect.objectContaining({
        method: 'GET',
        headers: { Authorization: 'Bearer session-jwt' },
      })
    )
  })

  it('throws 401 error when no active session exists', async () => {
    mockGetSession.mockResolvedValueOnce({
      data: { session: null },
      error: null,
    })

    await expect(apiRequest('/classes')).rejects.toMatchObject({
      status: 401,
      message: expect.stringMatching(/session has expired/i),
    })
  })

  it('attaches HTTP status and backend error message on non-OK responses', async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: async () => ({ error: 'Only teachers can view class insights.' }),
    })

    await expect(
      apiRequest('/insights/123/overview', { accessToken: 'explicit-token' })
    ).rejects.toMatchObject({
      status: 403,
      message: 'Only teachers can view class insights.',
    })
  })

  it('falls back cleanly when error response body is not valid JSON', async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 502,
      json: async () => {
        throw new Error('Unexpected token <')
      },
    })

    await expect(
      apiRequest('/classes', {
        accessToken: 'explicit-token',
        fallbackError: 'Service unavailable.',
      })
    ).rejects.toMatchObject({
      status: 502,
      message: 'Service unavailable.',
    })
  })
})
