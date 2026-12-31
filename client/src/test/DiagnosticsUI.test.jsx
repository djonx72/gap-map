import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const {
  mockGetStatus,
  mockGetResults,
  mockGetAttempts,
  mockGetAvailable,
  mockStartDiagnostic,
  mockGetDiagnostic,
  mockAnswerDiagnostic,
  mockGetStudentDetail,
} = vi.hoisted(() => ({
  mockGetStatus: vi.fn(),
  mockGetResults: vi.fn(),
  mockGetAttempts: vi.fn(),
  mockGetAvailable: vi.fn(),
  mockStartDiagnostic: vi.fn(),
  mockGetDiagnostic: vi.fn(),
  mockAnswerDiagnostic: vi.fn(),
  mockGetStudentDetail: vi.fn(),
}))

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: () => ({
    profile: { full_name: 'Ama Boateng', role: 'student' },
    logout: vi.fn(),
  }),
}))

vi.mock('../services/submissionApi.js', () => ({
  getSubmissionStatus: mockGetStatus,
  getQuizResults: mockGetResults,
  getQuizAttempts: mockGetAttempts,
}))

vi.mock('../services/diagnosticApi.js', () => ({
  getAvailableDiagnostics: mockGetAvailable,
  startDiagnostic: mockStartDiagnostic,
  getDiagnostic: mockGetDiagnostic,
  answerDiagnostic: mockAnswerDiagnostic,
}))

vi.mock('../services/insightsApi.js', () => ({
  getStudentDetail: mockGetStudentDetail,
  retryFailedAnalyses: vi.fn(),
}))

vi.mock('../services/profileApi.js', () => ({
  getClassStudentProfile: vi.fn(),
}))

import QuizResults from '../pages/QuizResults.jsx'
import DiagnosticFlowPage from '../pages/DiagnosticFlowPage.jsx'
import StudentInsightsPage from '../pages/StudentInsightsPage.jsx'

describe('Diagnostics UI', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetAttempts.mockResolvedValue([])
  })

  it('does NOT show follow-up card before analysis completes', async () => {
    mockGetStatus.mockResolvedValueOnce({
      total: 2,
      submitted: 2,
      done: 1,
      failed: 0,
      pending: 1,
      completed: false,
    })

    render(
      <MemoryRouter initialEntries={['/student/class/c1/quiz/q1/results']}>
        <Routes>
          <Route path="/student/class/:classId/quiz/:quizId/results" element={<QuizResults />} />
        </Routes>
      </MemoryRouter>
    )

    await act(async () => {
      await Promise.resolve()
    })

    expect(mockGetAvailable).not.toHaveBeenCalled()
    expect(screen.queryByText(/Want to find out exactly where this starts/i)).not.toBeInTheDocument()
  })

  it('renders DiagnosticFlowPage without verdict leaks and resumes via GET', async () => {
    mockGetDiagnostic.mockResolvedValueOnce({
      session_id: 's1',
      status: 'active',
      progress: { answered: 1, max: 6 },
      step: {
        step_order: 2,
        concept_id: 'con-1',
        concept_name: 'Equivalent fractions',
        question: {
          id: 'item-1',
          type: 'mcq',
          difficulty: 'easy',
          content: 'Which equals 1/2?',
          options: ['1/4', '2/4', '3/4', '1'],
        },
      },
    })

    render(
      <MemoryRouter initialEntries={['/student/class/c1/quiz/q1/follow-up/s1']}>
        <Routes>
          <Route path="/student/class/:classId/quiz/:quizId/follow-up/:sessionId" element={<DiagnosticFlowPage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('Which equals 1/2?')).toBeInTheDocument()
    expect(screen.getByText('Question 2 of up to 6')).toBeInTheDocument()
    expect(screen.queryByText(/correct/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/score/i)).not.toBeInTheDocument()
  })

  it('renders partial conclusion copy with Practise this link', async () => {
    mockGetDiagnostic.mockResolvedValueOnce({
      session_id: 's-partial',
      status: 'finished',
      progress: { answered: 6, max: 6 },
      conclusion: {
        status: 'found_prerequisite',
        headline: 'Found a gap',
        threshold_concept_id: 'con-pre',
        threshold_concept_name: 'Multiplication facts',
        partial: true,
        also_shaky_names: [],
      },
    })

    render(
      <MemoryRouter initialEntries={['/student/class/c1/quiz/q1/follow-up/s-partial']}>
        <Routes>
          <Route path="/student/class/:classId/quiz/:quizId/follow-up/:sessionId" element={<DiagnosticFlowPage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(
      await screen.findByText(/It looks like the tricky part is Multiplication facts/i)
    ).toBeInTheDocument()
    expect(
      screen.getByText(/We ran out of questions, so this is our best guess\./i)
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Practise this' })).toHaveAttribute(
      'href',
      '/practice?conceptId=con-pre'
    )
  })

  it('renders inconclusive conclusion copy with link back to results', async () => {
    mockGetDiagnostic.mockResolvedValueOnce({
      session_id: 's-inc',
      status: 'finished',
      progress: { answered: 1, max: 6 },
      conclusion: {
        status: 'inconclusive',
        headline: 'Inconclusive',
        threshold_concept_id: null,
        threshold_concept_name: null,
        partial: false,
      },
    })

    render(
      <MemoryRouter initialEntries={['/student/class/c1/quiz/q1/follow-up/s-inc']}>
        <Routes>
          <Route path="/student/class/:classId/quiz/:quizId/follow-up/:sessionId" element={<DiagnosticFlowPage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(
      await screen.findByText(/We couldn't narrow this down just yet/i)
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /back to results/i })).toHaveAttribute(
      'href',
      '/student/class/c1/quiz/q1/results'
    )
  })

  it('renders teacher Follow-up findings section on StudentInsightsPage', async () => {
    mockGetStudentDetail.mockResolvedValueOnce({
      student: { id: 'stu-1', full_name: 'Ama Boateng' },
      summary: { answered_count: 4, analysed_count: 4, overall_accuracy: 0.5 },
      group_by: 'topic',
      topics: [],
      answers: [],
      diagnostics: [
        {
          id: 'diag-1',
          quiz_id: 'q1',
          origin_concept: 'Adding fractions',
          threshold_concept: 'Multiplication facts',
          status: 'found_prerequisite',
          finished_at: '2026-12-20T10:00:00Z',
          path: [
            { concept: 'Equivalent fractions', verdict: 'incorrect' },
            { concept: 'Multiplication facts', verdict: 'incorrect' },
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

    expect(await screen.findByRole('heading', { name: 'Follow-up findings' })).toBeInTheDocument()
    expect(screen.getByText('Adding fractions → Multiplication facts')).toBeInTheDocument()
    expect(screen.getByText('Equivalent fractions: incorrect')).toBeInTheDocument()
    expect(screen.getByText('Multiplication facts: incorrect')).toBeInTheDocument()
  })
})
