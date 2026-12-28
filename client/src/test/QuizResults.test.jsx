import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const { mockGetStatus, mockGetResults, mockGetAttempts } = vi.hoisted(() => ({
  mockGetStatus: vi.fn(),
  mockGetResults: vi.fn(),
  mockGetAttempts: vi.fn(),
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

import QuizResults from '../pages/QuizResults.jsx'

function renderResults() {
  return render(
    <MemoryRouter initialEntries={['/student/class/cls-1/quiz/quiz-1/results']}>
      <Routes>
        <Route path="/student/class/:classId/quiz/:quizId/results" element={<QuizResults />} />
        <Route path="/student/class/:id" element={<div>Class Page</div>} />
      </Routes>
    </MemoryRouter>
  )
}

describe('QuizResults', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetAttempts.mockResolvedValue([])
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('polls status, displays progress, then loads and renders results with failed items excluded from score', async () => {
    vi.useFakeTimers()

    mockGetStatus
      .mockResolvedValueOnce({
        total: 2,
        submitted: 2,
        done: 1,
        failed: 0,
        pending: 1,
        completed: false,
      })
      .mockResolvedValueOnce({
        total: 2,
        submitted: 2,
        done: 1,
        failed: 1,
        pending: 0,
        completed: true,
      })

    mockGetResults.mockResolvedValueOnce([
      {
        question_id: 'q1',
        question_text: 'What is 1/2 + 1/2?',
        question_type: 'short',
        topic: 'Fractions',
        student_answer: '1',
        status: 'done',
        analysis_available: true,
        is_correct: true,
        root_gap: null,
        explanation: 'Correct!',
        next_step: null,
        confidence_score: 0.95,
      },
      {
        question_id: 'q2',
        question_text: 'Solve 2x = 8',
        question_type: 'short',
        topic: 'Algebra',
        student_answer: '4',
        status: 'failed',
        analysis_available: false,
        is_correct: null,
        root_gap: null,
        explanation: null,
        next_step: null,
        confidence_score: null,
      },
    ])

    renderResults()

    // Flush initial status poll
    await act(async () => {
      await Promise.resolve()
    })

    expect(screen.getByText(/Analysing your answers… 1 of 2/i)).toBeInTheDocument()

    // Advance 2s to trigger next poll -> completed -> fetches results
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000)
    })

    expect(mockGetResults).toHaveBeenCalledWith({ quizId: 'quiz-1' })
    expect(screen.getByText('100%')).toBeInTheDocument()
    expect(screen.getByText(/1 out of 1 correct/i)).toBeInTheDocument()
    expect(screen.getByText(/Score based on 1 of 2 analysed answers/i)).toBeInTheDocument()
    expect(screen.getByText(/Analysis unavailable for this question/i)).toBeInTheDocument()
  })

  it('shows calm timeout message after 3 minutes of pending polling', async () => {
    vi.useFakeTimers()

    mockGetStatus.mockResolvedValue({
      total: 5,
      submitted: 5,
      done: 2,
      failed: 0,
      pending: 3,
      completed: false,
    })

    renderResults()

    await act(async () => {
      await Promise.resolve()
    })

    expect(screen.getByText(/Analysing your answers… 2 of 5/i)).toBeInTheDocument()

    // Advance past 3 minutes (180s)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(185_000)
    })

    expect(
      screen.getByText(/This is taking longer than usual\. You can leave this page\. Your results will be waiting in your class\./i)
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /back to class/i })).toBeInTheDocument()
  })

  it('shows a quiet Concept line under Area to review when concept_name exists and hides it when null', async () => {
    mockGetStatus.mockResolvedValueOnce({
      total: 2,
      submitted: 2,
      done: 2,
      failed: 0,
      pending: 0,
      completed: true,
    })

    mockGetResults.mockResolvedValueOnce([
      {
        question_id: 'q1',
        question_text: 'Calculate 1/2 + 1/3',
        question_type: 'short',
        topic: 'Fractions',
        student_answer: '2/5',
        status: 'done',
        analysis_available: true,
        is_correct: false,
        root_gap: 'Added denominators directly',
        concept_name: 'Equivalent fractions and simplifying fractions',
        explanation: 'Find a common denominator first.',
        next_step: 'Practise equivalent fractions.',
        confidence_score: 0.92,
      },
      {
        question_id: 'q2',
        question_text: 'Name the capital of Ghana',
        question_type: 'short',
        topic: 'Geography',
        student_answer: 'Kumasi',
        status: 'done',
        analysis_available: true,
        is_correct: false,
        root_gap: 'Capitals of Ghana',
        concept_name: null,
        explanation: 'The capital is Accra.',
        next_step: 'Review Ghana regions.',
        confidence_score: 0.95,
      },
    ])

    renderResults()

    expect(
      await screen.findByText('Concept: Equivalent fractions and simplifying fractions')
    ).toBeInTheDocument()
    expect(screen.getAllByText(/^Concept:/i)).toHaveLength(1)
  })

  it('renders 0% ScoreRing and CountUp final value immediately under reduced motion', async () => {
    const originalMatchMedia = window.matchMedia
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    mockGetStatus.mockResolvedValueOnce({
      total: 1,
      submitted: 1,
      done: 1,
      failed: 0,
      pending: 0,
      completed: true,
    })

    mockGetResults.mockResolvedValueOnce([
      {
        question_id: 'q1',
        question_text: 'What is 1/2 + 1/3?',
        question_type: 'short',
        topic: 'Fractions',
        student_answer: '2/5',
        status: 'done',
        analysis_available: true,
        is_correct: false,
        root_gap: 'Equivalent fractions',
        concept_name: null,
        explanation: 'Find a common denominator first.',
        next_step: 'Practise equivalent fractions.',
        confidence_score: 0.9,
      },
    ])

    renderResults()

    expect(await screen.findByRole('img', { name: 'Score: 0%' })).toBeInTheDocument()
    expect(screen.getByText('0%')).toBeInTheDocument()
    expect(screen.getByText(/0 out of 1 correct/i)).toBeInTheDocument()
    expect(screen.getByText('Needs review')).toBeInTheDocument()

    window.matchMedia = originalMatchMedia
  })

  it('shows calm delayed copy and slows polling to 5s when delayed:true, then resumes 2s when cleared', async () => {
    vi.useFakeTimers()

    mockGetStatus
      .mockResolvedValueOnce({
        total: 3,
        submitted: 3,
        done: 1,
        failed: 0,
        pending: 2,
        completed: false,
        delayed: true,
      })
      .mockResolvedValueOnce({
        total: 3,
        submitted: 3,
        done: 2,
        failed: 0,
        pending: 1,
        completed: false,
        delayed: false,
      })
      .mockResolvedValueOnce({
        total: 3,
        submitted: 3,
        done: 3,
        failed: 0,
        pending: 0,
        completed: true,
        delayed: false,
      })

    mockGetResults.mockResolvedValueOnce([
      {
        question_id: 'q1',
        question_text: 'Q1',
        question_type: 'short',
        topic: 'Fractions',
        student_answer: '1',
        status: 'done',
        analysis_available: true,
        is_correct: true,
        root_gap: null,
        explanation: 'Nice!',
        next_step: null,
        confidence_score: 0.9,
      },
    ])

    renderResults()

    await act(async () => {
      await Promise.resolve()
    })

    expect(
      screen.getByText(
        /Your answers are saved\. Analysis is taking longer than usual\. We'll finish it automatically\./i,
        { selector: 'p' }
      )
    ).toBeInTheDocument()
    expect(screen.getByText(/You can leave this page and return later/i)).toBeInTheDocument()

    // Should NOT poll after 2s while delayed
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000)
    })
    expect(mockGetStatus).toHaveBeenCalledTimes(1)

    // Polls at 5s mark -> receives delayed: false
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000)
    })
    expect(mockGetStatus).toHaveBeenCalledTimes(2)
    expect(screen.getByText(/Analysing your answers… 2 of 3/i)).toBeInTheDocument()

    // Resumes 2s interval once delayed clears
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000)
    })
    expect(mockGetStatus).toHaveBeenCalledTimes(3)
    expect(mockGetResults).toHaveBeenCalledTimes(1)
  })

  it('renders attempt switcher chips with pending score as em-dash and switches attempts via URL', async () => {
    mockGetAttempts.mockResolvedValue([
      { attempt_number: 1, submitted_at: '2026-01-01T10:00:00Z', total: 2, analysed: 2, pending: 0, failed: 0, correct: 1, score: 50 },
      { attempt_number: 2, submitted_at: '2026-01-02T10:00:00Z', total: 2, analysed: 1, pending: 1, failed: 0, correct: 1, score: null },
    ])

    mockGetStatus.mockResolvedValue({
      total: 2,
      submitted: 2,
      done: 2,
      failed: 0,
      pending: 0,
      completed: true,
      attempt_number: 2,
    })

    mockGetResults.mockResolvedValue([
      {
        question_id: 'q1',
        question_text: 'What is 1/2 + 1/2?',
        question_type: 'short',
        topic: 'Fractions',
        student_answer: '1',
        status: 'done',
        analysis_available: true,
        is_correct: true,
        root_gap: null,
        explanation: 'Nice!',
      },
    ])

    const { getByRole, findByText } = render(
      <MemoryRouter initialEntries={['/student/class/cls-1/quiz/quiz-1/results']}>
        <Routes>
          <Route path="/student/class/:classId/quiz/:quizId/results" element={<QuizResults />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await findByText('Attempt 1: 50% → Attempt 2: —')).toBeInTheDocument()
    const attempt1Btn = getByRole('button', { name: 'Attempt 1 (50%)' })
    expect(attempt1Btn).toBeInTheDocument()
    expect(getByRole('button', { name: 'Attempt 2 (—)' })).toBeInTheDocument()

    // Click Attempt 1 chip to switch
    await act(async () => {
      attempt1Btn.click()
      await Promise.resolve()
    })
    expect(mockGetStatus).toHaveBeenCalledWith({ quizId: 'quiz-1', attempt: 1 })
    expect(mockGetResults).toHaveBeenCalledWith({ quizId: 'quiz-1', attempt: 1 })
  })

  it('shows revealed correct answer and explanation only when provided by the backend', async () => {
    mockGetStatus.mockResolvedValueOnce({
      total: 2,
      submitted: 2,
      done: 2,
      failed: 0,
      pending: 0,
      completed: true,
    })

    mockGetResults.mockResolvedValueOnce([
      {
        question_id: 'q1',
        question_text: 'Solve x + 2 = 5',
        question_type: 'short',
        topic: 'Algebra',
        student_answer: '2',
        status: 'done',
        analysis_available: true,
        is_correct: false,
        root_gap: 'Inverse operations',
        explanation: 'Subtract 2 from both sides.',
        correct_answer: '3',
        question_explanation: 'x = 5 - 2 = 3.',
      },
      {
        question_id: 'q2',
        question_text: 'What is 3 + 4?',
        question_type: 'short',
        topic: 'Arithmetic',
        student_answer: '7',
        status: 'done',
        analysis_available: true,
        is_correct: true,
        root_gap: null,
        explanation: 'Good job!',
      },
    ])

    renderResults()

    expect(await screen.findByText('x = 5 - 2 = 3.')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { name: 'Correct answer' })).toHaveLength(1)
  })
})
