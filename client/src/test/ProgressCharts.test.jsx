import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const {
  mockGetMyProfile,
  mockGetMyTrajectory,
  mockGetStudentTrajectory,
  mockGetStudentDetail,
  mockGetClassStudentProfile,
} = vi.hoisted(() => ({
  mockGetMyProfile: vi.fn(),
  mockGetMyTrajectory: vi.fn(),
  mockGetStudentTrajectory: vi.fn(),
  mockGetStudentDetail: vi.fn(),
  mockGetClassStudentProfile: vi.fn(),
}))

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: () => ({
    profile: { full_name: 'Ama Boateng', role: 'student' },
    logout: vi.fn(),
  }),
}))

vi.mock('../services/profileApi.js', () => ({
  getMyProfile: mockGetMyProfile,
  getClassStudentProfile: mockGetClassStudentProfile,
}))

vi.mock('../services/trajectoryApi.js', () => ({
  getMyTrajectory: mockGetMyTrajectory,
  getStudentTrajectory: mockGetStudentTrajectory,
  getClassTrajectory: vi.fn(),
}))

vi.mock('../services/insightsApi.js', () => ({
  getStudentDetail: mockGetStudentDetail,
  retryFailedAnalyses: vi.fn(),
}))

vi.mock('../components/feedback/index.js', () => ({
  useDelayedLoading: (loading) => loading,
  useToast: () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }),
}))

import LineChart from '../components/charts/LineChart.jsx'
import StudentProfilePage from '../pages/StudentProfilePage.jsx'
import StudentInsightsPage from '../pages/StudentInsightsPage.jsx'
import ReportPanel from '../components/insights/ReportPanel.jsx'

describe('LineChart', () => {
  it('renders Not enough data yet when fewer than 2 points are given', () => {
    render(<LineChart points={[{ at: '2026-01-01T00:00:00Z', score: 0.5, source: 'quiz', confidence: 0.8 }]} />)
    expect(screen.getByText('Not enough data yet')).toBeInTheDocument()
  })

  it('renders distinct source markers, hollow low-confidence marker, and toggles accessible table view', () => {
    const points = [
      { at: '2026-01-01T00:00:00Z', score: 0.4, source: 'quiz', confidence: 0.3 },
      { at: '2026-01-05T00:00:00Z', score: 0.6, source: 'diagnostic', confidence: 0.7 },
      { at: '2026-01-10T00:00:00Z', score: 0.85, source: 'practice', confidence: 0.9 },
    ]
    const { container } = render(<LineChart points={points} title="Fractions progress" />)

    expect(screen.getByRole('img', { name: 'Fractions progress' })).toBeInTheDocument()
    expect(container.querySelector('polygon')).toBeInTheDocument() // diagnostic diamond
    expect(container.querySelectorAll('rect').length).toBeGreaterThan(3) // bands + practice square
    expect(screen.getByText('Low confidence')).toBeInTheDocument()

    // Toggle to accessible table
    fireEvent.click(screen.getByRole('button', { name: 'View as table' }))
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByText('Follow-up')).toBeInTheDocument()
    expect(screen.getByText('Practice')).toBeInTheDocument()
    expect(screen.getByText('85%')).toBeInTheDocument()
  })

  it('omits draw transition style under prefers-reduced-motion', () => {
    const orig = window.matchMedia
    window.matchMedia = vi.fn().mockImplementation((q) => ({
      matches: q === '(prefers-reduced-motion: reduce)',
      media: q,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    const { container } = render(
      <LineChart
        points={[
          { at: '2026-01-01T00:00:00Z', score: 0.4, source: 'quiz', confidence: 0.8 },
          { at: '2026-01-02T00:00:00Z', score: 0.8, source: 'quiz', confidence: 0.8 },
        ]}
      />
    )
    const linePath = container.querySelector('path[pathLength="1"]')
    expect(linePath.getAttribute('style')).toBeNull()
    window.matchMedia = orig
  })
})

describe('Progress integrations', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("shows Gaps you've closed counter and concept chart on StudentProfilePage", async () => {
    mockGetMyProfile.mockResolvedValueOnce({
      student_id: 's1',
      by_subject: {
        Mathematics: [
          {
            concept_id: 'c1',
            name: 'Equivalent fractions',
            subject: 'Mathematics',
            level: 'strong',
            score: 0.85,
            confidence: 0.9,
            answers: 6,
            may_stem_from: [],
          },
        ],
      },
      not_enough_data: [],
    })
    mockGetMyTrajectory.mockResolvedValue({
      summary: { gaps_closed: 2 },
      concepts: [
        {
          concept_id: 'c1',
          name: 'Equivalent fractions',
          outcome: { outcome: 'closed' },
          series: [
            { at: '2026-01-01T00:00:00Z', score: 0.3, source: 'quiz', confidence: 0.7 },
            { at: '2026-01-10T00:00:00Z', score: 0.85, source: 'quiz', confidence: 0.9 },
          ],
        },
      ],
    })

    render(
      <MemoryRouter initialEntries={['/profile']}>
        <Routes>
          <Route path="/profile" element={<StudentProfilePage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText("Gaps you've closed")).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Equivalent fractions' }))
    expect(await screen.findByText('You closed this gap.')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Equivalent fractions progress' })).toBeInTheDocument()
  })

  it('renders teacher Progress tab with class-scoped note and chart', async () => {
    mockGetStudentDetail.mockResolvedValueOnce({
      student: { id: 'stu-1', full_name: 'Ama Boateng' },
      summary: { answered_count: 4, analysed_count: 4, overall_accuracy: 0.7 },
      group_by: 'topic',
      topics: [],
      answers: [],
    })
    mockGetStudentTrajectory.mockResolvedValueOnce({
      summary: { gaps_closed: 1 },
      concepts: [
        {
          concept_id: 'c1',
          name: 'Fractions',
          outcome: { outcome: 'closed' },
          series: [
            { at: '2026-01-01T00:00:00Z', score: 0.4, source: 'quiz', confidence: 0.7 },
            { at: '2026-01-12T00:00:00Z', score: 0.82, source: 'diagnostic', confidence: 0.8 },
          ],
        },
      ],
    })

    render(
      <MemoryRouter initialEntries={['/class/c1/insights/students/stu-1']}>
        <Routes>
          <Route path="/class/:classId/insights/students/:studentId" element={<StudentInsightsPage />} />
        </Routes>
      </MemoryRouter>
    )

    fireEvent.click(await screen.findByRole('tab', { name: 'Progress' }))
    expect(await screen.findByText(/Practice activity is not included/i)).toBeInTheDocument()
    expect(screen.getByText('Gap closed')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Fractions progress' })).toBeInTheDocument()
  })

  it('renders report improvement sentence in ReportPanel when present', async () => {
    render(
      <MemoryRouter>
        <ReportPanel
          classId="c1"
          onLoadLatest={async () => ({
            headline: 'Class summary',
            improvement: '2 gaps closed and 0 worsened; biggest improvement: Fractions.',
            gaps: [],
            teaching_actions: [],
            students_to_check_in_with: [],
            generated_at: '2026-01-15T10:00:00Z',
            based_on: { students: 10, analysed_answers: 40 },
          })}
          onGenerate={async () => null}
        />
      </MemoryRouter>
    )

    expect(
      await screen.findByText('2 gaps closed and 0 worsened; biggest improvement: Fractions.')
    ).toBeInTheDocument()
  })
})
