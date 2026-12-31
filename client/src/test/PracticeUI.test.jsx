import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const {
  mockGetRecommendations,
  mockStartPractice,
  mockGetSession,
  mockGetHint,
  mockSubmitAnswer,
  mockReportItem,
  mockGetSchoolClasses,
} = vi.hoisted(() => ({
  mockGetRecommendations: vi.fn(),
  mockStartPractice: vi.fn(),
  mockGetSession: vi.fn(),
  mockGetHint: vi.fn(),
  mockSubmitAnswer: vi.fn(),
  mockReportItem: vi.fn(),
  mockGetSchoolClasses: vi.fn(),
}))

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: () => ({
    profile: { full_name: 'Ama Boateng', role: 'student' },
    logout: vi.fn(),
  }),
}))

vi.mock('../services/practiceApi.js', () => ({
  getPracticeRecommendations: mockGetRecommendations,
  startPractice: mockStartPractice,
  getPracticeSession: mockGetSession,
  getPracticeHint: mockGetHint,
  submitPracticeAnswer: mockSubmitAnswer,
  reportPracticeItem: mockReportItem,
}))

vi.mock('../services/classApi.js', () => ({
  getSchoolClasses: mockGetSchoolClasses,
}))

vi.mock('../components/feedback/index.js', () => ({
  useDelayedLoading: (loading) => loading,
  useToast: () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }),
}))

import StudentDashboardPage from '../pages/StudentDashboardPage.jsx'
import PracticePage from '../pages/PracticePage.jsx'

describe('Practice UI', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetSchoolClasses.mockResolvedValue([])
  })

  it("renders Today's practice card on StudentDashboardPage and empty state when none recommended", async () => {
    mockGetRecommendations.mockResolvedValueOnce({
      recommendations: [
        { concept_id: 'c1', name: 'Equivalent fractions', reason: 'Foundation gap found.' },
      ],
    })

    const { unmount } = render(
      <MemoryRouter initialEntries={['/student-dashboard']}>
        <Routes>
          <Route path="/student-dashboard" element={<StudentDashboardPage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(
      await screen.findByText("Today's practice: Equivalent fractions, about 5 minutes")
    ).toBeInTheDocument()
    unmount()

    mockGetRecommendations.mockResolvedValueOnce({ recommendations: [] })
    render(
      <MemoryRouter initialEntries={['/student-dashboard']}>
        <Routes>
          <Route path="/student-dashboard" element={<StudentDashboardPage />} />
        </Routes>
      </MemoryRouter>
    )
    expect(await screen.findByText('No practice recommended yet')).toBeInTheDocument()
  })

  it('supports hint flow, instant feedback, reporting, and summary wording with resume', async () => {
    const user = userEvent.setup()

    mockGetSession.mockResolvedValueOnce({
      session_id: 'ps-1',
      status: 'active',
      step_order: 1,
      total: 5,
      item: {
        id: 'item-1',
        type: 'short',
        difficulty: 'easy',
        content: 'Write 0.5 as a fraction',
        options: null,
      },
    })
    mockGetHint.mockResolvedValueOnce({ hint: 'Think of 5 out of 10.' })
    mockReportItem.mockResolvedValueOnce({ reported: true, flagged: false })
    mockSubmitAnswer.mockResolvedValueOnce({
      verdict: 'correct',
      correct_answer: '1/2',
      explanation: '5/10 simplifies to 1/2.',
      summary: {
        session_id: 'ps-1',
        status: 'finished',
        correct: 4,
        total: 5,
        concept_name: 'Equivalent fractions',
        profile_level_before: 'gap',
        profile_level_after: 'developing',
        encouragement: 'Every answer helps you build a stronger foundation.',
      },
    })

    render(
      <MemoryRouter initialEntries={['/practice/ps-1']}>
        <Routes>
          <Route path="/practice/:sessionId" element={<PracticePage />} />
          <Route path="/student-dashboard" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('Write 0.5 as a fraction')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show hint' }))
    expect(await screen.findByText('Think of 5 out of 10.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /report a problem/i }))
    expect(await screen.findByText('Thanks — problem reported')).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText(/type your answer/i), '1/2')
    await user.click(screen.getByRole('button', { name: 'Check answer' }))

    expect(await screen.findByText(/Nice work — correct!/i)).toBeInTheDocument()
    expect(screen.getByText('5/10 simplifies to 1/2.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'See summary' }))
    expect(await screen.findByText('You got 4 of 5')).toBeInTheDocument()
    expect(screen.getByText('Worth working on')).toBeInTheDocument()
    expect(screen.getByText('Getting there')).toBeInTheDocument()
  })

  it('handles 429 daily cap without retry button and 503 busy with retry', async () => {
    const capErr = new Error("You've reached today's practice limit. Try again tomorrow.")
    capErr.status = 429
    mockStartPractice.mockRejectedValueOnce(capErr)

    const { unmount } = render(
      <MemoryRouter initialEntries={['/practice?conceptId=c-cap']}>
        <Routes>
          <Route path="/practice" element={<PracticePage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(
      await screen.findByText("You've reached today's practice limit. Try again tomorrow.")
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
    unmount()

    const busyErr = new Error('Practice items are temporarily unavailable.')
    busyErr.status = 503
    mockStartPractice.mockRejectedValueOnce(busyErr)

    render(
      <MemoryRouter initialEntries={['/practice?conceptId=c-busy']}>
        <Routes>
          <Route path="/practice" element={<PracticePage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('Practice items are temporarily unavailable.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })
})
