import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const { mockGetHealth, mockRetryAnalyses, mockToast } = vi.hoisted(() => ({
  mockGetHealth: vi.fn(),
  mockRetryAnalyses: vi.fn(),
  mockToast: {
    success: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
  },
}))

vi.mock('../services/classApi.js', () => ({
  getClassAnalysisHealth: mockGetHealth,
  retryClassAnalyses: mockRetryAnalyses,
}))

vi.mock('../components/feedback/index.js', () => ({
  useToast: () => ({ toast: mockToast }),
}))

import SystemHealthPanel from '../components/dashboard/SystemHealthPanel.jsx'
import PendingAnalysisNotice from '../components/insights/PendingAnalysisNotice.jsx'

describe('SystemHealthPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('stays quiet and collapsed when healthy, and does NOT poll when idle', async () => {
    vi.useFakeTimers()
    mockGetHealth.mockResolvedValue({
      counts: { pending: 0, processing: 0, failed: 0 },
      ai: { state: 'ok', since: null, retryAt: null, consecutiveFailures: 0 },
      last_error: null,
      healthy: true,
    })

    render(<SystemHealthPanel classId="cls-1" />)

    await act(async () => {
      await Promise.resolve()
    })

    expect(mockGetHealth).toHaveBeenCalledTimes(1)
    expect(screen.getByText('All analyses are up to date')).toBeInTheDocument()
    const toggle = screen.getByRole('button', { name: /system health/i })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    // Advance 60s -> zero additional polls while collapsed and idle
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(mockGetHealth).toHaveBeenCalledTimes(1)

    // Opening the panel starts 20s polling
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000)
    })
    expect(mockGetHealth).toHaveBeenCalledTimes(2)
  })

  it('auto-expands when unhealthy, shows plain-language AI state and last error, retries failed analyses with toast, and refreshes', async () => {
    vi.useFakeTimers()
    mockGetHealth
      .mockResolvedValueOnce({
        counts: { pending: 2, processing: 1, failed: 3 },
        ai: { state: 'cooldown', since: null, retryAt: null, consecutiveFailures: 0 },
        last_error: 'rate_limited',
        healthy: false,
      })
      .mockResolvedValueOnce({
        counts: { pending: 5, processing: 1, failed: 0 },
        ai: { state: 'ok', since: null, retryAt: null, consecutiveFailures: 0 },
        last_error: null,
        healthy: false,
      })

    mockRetryAnalyses.mockResolvedValueOnce({ requeued: 3 })

    render(<SystemHealthPanel classId="cls-1" />)

    await act(async () => {
      await Promise.resolve()
    })

    const toggle = screen.getByRole('button', { name: /system health/i })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Delayed')).toBeInTheDocument()
    expect(screen.getByText(/The AI service was busy/i)).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()

    // Click Retry failed
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /retry failed/i }))
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(mockRetryAnalyses).toHaveBeenCalledWith({ classId: 'cls-1' })
    expect(mockToast.success).toHaveBeenCalledWith('Reset 3 failed analyses to retry')
    expect(mockGetHealth).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Working normally')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /retry failed/i })).toBeDisabled()
  })

  it('PendingAnalysisNotice renders a link to the class dashboard system health panel', () => {
    render(
      <MemoryRouter>
        <PendingAnalysisNotice count={4} healthHref="/class/cls-42#system-health" />
      </MemoryRouter>
    )

    const link = screen.getByRole('link', { name: /view system health/i })
    expect(link).toHaveAttribute('href', '/class/cls-42#system-health')
  })
})
