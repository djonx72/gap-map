import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

const {
  mockGetOverview,
  mockGetHeatmap,
  mockGetRoster,
  mockGetLatestReport,
  mockGenerateReport,
  mockRetryFailedAnalyses,
  mockGetConceptSuggestions,
  mockReviewConceptSuggestion,
} = vi.hoisted(() => ({
  mockGetOverview: vi.fn(),
  mockGetHeatmap: vi.fn(),
  mockGetRoster: vi.fn(),
  mockGetLatestReport: vi.fn(),
  mockGenerateReport: vi.fn(),
  mockRetryFailedAnalyses: vi.fn(),
  mockGetConceptSuggestions: vi.fn(),
  mockReviewConceptSuggestion: vi.fn(),
}))

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: () => ({
    profile: { full_name: 'Ms. Osei', role: 'teacher' },
    logout: vi.fn(),
  }),
}))

vi.mock('../services/insightsApi.js', () => ({
  getOverview: mockGetOverview,
  getHeatmap: mockGetHeatmap,
  getRoster: mockGetRoster,
  getLatestReport: mockGetLatestReport,
  generateReport: mockGenerateReport,
  retryFailedAnalyses: mockRetryFailedAnalyses,
  getConceptSuggestions: mockGetConceptSuggestions,
  reviewConceptSuggestion: mockReviewConceptSuggestion,
}))

import ClassInsightsPage from '../pages/ClassInsightsPage.jsx'

function LocationSearchEcho() {
  const location = useLocation()
  return <div data-testid="location-search">{location.search}</div>
}

function renderInsights(initialUrl = '/class/cls-1/insights') {
  return render(
    <MemoryRouter initialEntries={[initialUrl]}>
      <LocationSearchEcho />
      <Routes>
        <Route path="/class/:classId/insights" element={<ClassInsightsPage />} />
      </Routes>
    </MemoryRouter>
  )
}

const sampleOverview = {
  class: { id: 'cls-1', name: 'JHS 2A Maths', subject: 'Mathematics' },
  group_by: 'topic',
  unclassified_count: 0,
  student_count: 2,
  question_count: 3,
  students_with_submissions: 2,
  completed_students: 1,
  total_analysed_answers: 4,
  pending_analysis_count: 2,
  class_accuracy: 0.75,
  students_needing_attention: 1,
  top_gaps: [
    {
      key: 'fractions',
      label: 'Fractions',
      accuracy: 0.33,
      attempts: 3,
      students_struggling: 1,
    },
  ],
  needs_attention: [
    {
      id: 's1',
      full_name: 'Ama Boateng',
      reasons: ['low_average', 'overdue_quiz'],
      average_accuracy: 0.38,
      overdue_quizzes: [{ quiz_id: 'qz-1', title: 'Fractions 1' }],
    },
  ],
}

const sampleTopicHeatmap = {
  group_by: 'topic',
  unclassified_count: 0,
  topics: [{ key: 'fractions', label: 'Fractions', question_count: 3 }],
  students: [
    {
      id: 's1',
      full_name: 'Ama Boateng',
      answered_count: 3,
      overall_accuracy: 0.38,
      cells: {
        fractions: { attempts: 3, correct: 1, pending: 1, accuracy: 0.33, level: 'critical' },
      },
    },
  ],
  thresholds: { strong: 0.8, weak: 0.5 },
  pending_analysis_count: 2,
}

describe('ClassInsightsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetLatestReport.mockResolvedValue({ report: null })
    mockGetConceptSuggestions.mockResolvedValue({ suggestions: [] })
  })

  it('loads overview, heatmap, and roster, renders Top gaps & Needs attention, persists filters in URL, and focuses column on Top gap click', async () => {
    mockGetRoster.mockResolvedValue({
      quizzes: [{ quiz_id: 'qz-1', title: 'Fractions 1', status: 'published', due_at: null, question_count: 3 }],
      students: [],
    })
    mockGetOverview.mockResolvedValue(sampleOverview)
    mockGetHeatmap.mockImplementation(async ({ groupBy }) => {
      if (groupBy === 'concept') {
        return {
          ...sampleTopicHeatmap,
          group_by: 'concept',
          topics: [{ key: 'c-1', label: 'Equivalent fractions', question_count: 2 }],
        }
      }
      return sampleTopicHeatmap
    })

    renderInsights()

    expect(await screen.findByText('JHS 2A Maths')).toBeInTheDocument()
    expect(screen.getByText(/2 answers are still awaiting analysis/i)).toBeInTheDocument()

    // Top gaps & Needs attention
    expect(screen.getByRole('heading', { name: 'Top gaps' })).toBeInTheDocument()
    expect(screen.getByText('1 of 2 students struggling')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Needs attention' })).toBeInTheDocument()
    expect(screen.getByText("Average 38% · Quiz 'Fractions 1' overdue")).toBeInTheDocument()

    // Concept toggle appears because concept-mode heatmap returned >= 1 column
    const conceptsRadio = await screen.findByRole('radio', { name: 'Concepts' })
    expect(conceptsRadio).toBeInTheDocument()

    // Clicking a Top gap focuses that column via ?focus=fractions
    fireEvent.click(screen.getByRole('button', { name: /Fractions.*1 of 2 students struggling/i }))
    expect(screen.getByTestId('location-search').textContent).toContain('focus=fractions')

    // Changing quiz filter persists quizId in URL and reloads overview + heatmap
    fireEvent.change(screen.getByLabelText('Filter by quiz'), { target: { value: 'qz-1' } })
    await waitFor(() => {
      expect(screen.getByTestId('location-search').textContent).toContain('quizId=qz-1')
    })
    expect(mockGetOverview).toHaveBeenCalledWith(
      expect.objectContaining({ classId: 'cls-1', quizId: 'qz-1', groupBy: 'topic' })
    )

    // Switching to Concepts persists groupBy=concept in URL and refetches saved report
    fireEvent.click(screen.getByRole('radio', { name: 'Concepts' }))
    await waitFor(() => {
      expect(screen.getByTestId('location-search').textContent).toContain('groupBy=concept')
    })
    await waitFor(() => {
      expect(mockGetLatestReport).toHaveBeenCalledWith(
        expect.objectContaining({ classId: 'cls-1', quizId: 'qz-1', groupBy: 'concept' })
      )
    })
    expect(mockGenerateReport).not.toHaveBeenCalled()

    // Retry analysis button still works
    mockRetryFailedAnalyses.mockResolvedValueOnce({ requeued: 2 })
    fireEvent.click(screen.getByRole('button', { name: /retry analysis/i }))
    expect(mockRetryFailedAnalyses).toHaveBeenCalledWith({ classId: 'cls-1' })
    expect(await screen.findByText(/Requeued 2 failed answers for analysis/i)).toBeInTheDocument()
  })

  it('hides the Concepts toggle and shows muted note when concept-mode heatmap has zero columns', async () => {
    mockGetRoster.mockResolvedValue({ quizzes: [{ quiz_id: 'qz-1', title: 'Quiz 1' }], students: [] })
    mockGetOverview.mockResolvedValue(sampleOverview)
    mockGetHeatmap.mockImplementation(async ({ groupBy }) => {
      if (groupBy === 'concept') {
        return { ...sampleTopicHeatmap, group_by: 'concept', topics: [] }
      }
      return sampleTopicHeatmap
    })

    renderInsights()

    expect(await screen.findByText('JHS 2A Maths')).toBeInTheDocument()
    expect(
      await screen.findByText(/Concept view appears once your class subject has a concept list/i)
    ).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Concepts' })).not.toBeInTheDocument()
  })

  it('shows specific empty states for no students, no quizzes, and no submissions', async () => {
    // 1. No students
    mockGetRoster.mockResolvedValueOnce({ quizzes: [], students: [] })
    mockGetOverview.mockResolvedValueOnce({
      ...sampleOverview,
      student_count: 0,
      students_with_submissions: 0,
      top_gaps: [],
      needs_attention: [],
    })
    mockGetHeatmap.mockResolvedValue({ ...sampleTopicHeatmap, students: [], topics: [] })

    const { unmount } = renderInsights()
    expect(
      (await screen.findAllByText(/No students have joined this class yet\./i)).length
    ).toBeGreaterThanOrEqual(1)
    unmount()

    // 2. No quizzes
    mockGetRoster.mockResolvedValueOnce({ quizzes: [], students: [{ id: 's1' }] })
    mockGetOverview.mockResolvedValueOnce({
      ...sampleOverview,
      student_count: 2,
      students_with_submissions: 0,
      top_gaps: [],
      needs_attention: [],
    })
    const { unmount: unmount2 } = renderInsights()
    expect(await screen.findByText(/No quizzes published yet\./i)).toBeInTheDocument()
    unmount2()

    // 3. No submissions
    mockGetRoster.mockResolvedValueOnce({ quizzes: [{ quiz_id: 'qz-1', title: 'Q1' }], students: [{ id: 's1' }] })
    mockGetOverview.mockResolvedValueOnce({
      ...sampleOverview,
      student_count: 2,
      students_with_submissions: 0,
      top_gaps: [],
      needs_attention: [],
    })
    renderInsights()
    expect(await screen.findByText(/No submissions yet\./i)).toBeInTheDocument()
  })

  it('persists attempt selector in URL and reloads overview, heatmap, and saved report for selected mode', async () => {
    mockGetRoster.mockResolvedValue({
      quizzes: [{ quiz_id: 'qz-1', title: 'Fractions 1', status: 'published', due_at: null, question_count: 3 }],
      students: [],
    })
    mockGetOverview.mockResolvedValue(sampleOverview)
    mockGetHeatmap.mockResolvedValue(sampleTopicHeatmap)

    renderInsights()

    expect(await screen.findByText('JHS 2A Maths')).toBeInTheDocument()
    const attemptSelect = screen.getByLabelText('Filter by attempt mode')
    expect(attemptSelect).toHaveValue('latest')

    fireEvent.change(attemptSelect, { target: { value: 'best' } })
    await waitFor(() => {
      expect(screen.getByTestId('location-search').textContent).toContain('attempt=best')
    })
    await waitFor(() => {
      expect(mockGetOverview).toHaveBeenCalledWith(
        expect.objectContaining({ classId: 'cls-1', attempt: 'best' })
      )
      expect(mockGetHeatmap).toHaveBeenCalledWith(
        expect.objectContaining({ classId: 'cls-1', attempt: 'best' })
      )
      expect(mockGetLatestReport).toHaveBeenCalledWith(
        expect.objectContaining({ classId: 'cls-1', attempt: 'best' })
      )
    })
  })
})
