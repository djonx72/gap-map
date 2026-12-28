import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const { mockTakeQuiz, mockSubmitQuiz } = vi.hoisted(() => ({
  mockTakeQuiz: vi.fn(),
  mockSubmitQuiz: vi.fn(),
}))

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: () => ({
    profile: { full_name: 'Ama Boateng', role: 'student' },
    logout: vi.fn(),
  }),
}))

vi.mock('../services/quizApi.js', () => ({
  takeQuiz: mockTakeQuiz,
}))

vi.mock('../services/submissionApi.js', () => ({
  submitQuiz: mockSubmitQuiz,
}))

import QuizPage from '../pages/QuizPage.jsx'

describe('QuizPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
  })

  it('renders the true DifficultyBadge level, validates non-empty answers, and submits the quiz with quiz_id', async () => {
    const user = userEvent.setup()

    mockTakeQuiz.mockResolvedValueOnce({
      quiz: { id: 'quiz-1', title: 'Quiz 1', status: 'published', due_at: null },
      questions: [
        {
          id: 'q1',
          topic: 'Fractions',
          type: 'mcq',
          difficulty: 'easy',
          content: 'What is 1/2 + 1/4?',
          options: ['1/4', '2/6', '3/4', '1'],
        },
        {
          id: 'q2',
          topic: 'Algebra',
          type: 'short',
          difficulty: 'hard',
          content: 'Solve 3x - 7 = 14',
          options: null,
        },
      ],
    })

    mockSubmitQuiz.mockResolvedValueOnce({
      quiz_id: 'quiz-1',
      total: 2,
      pending: 1,
    })

    render(
      <MemoryRouter initialEntries={['/student/class/cls-1/quiz/quiz-1']}>
        <Routes>
          <Route path="/student/class/:classId/quiz/:quizId" element={<QuizPage />} />
          <Route path="/student/class/:classId/quiz/:quizId/results" element={<div>Results Page</div>} />
        </Routes>
      </MemoryRouter>
    )

    // Question 1 loads with Easy badge (regression check for the difficulty -> level prop fix)
    expect(await screen.findByText('What is 1/2 + 1/4?')).toBeInTheDocument()
    expect(screen.getByText('Quiz 1')).toBeInTheDocument()
    expect(screen.getByText('Easy')).toBeInTheDocument()

    // Trying to advance without selecting an answer shows validation error
    await user.click(screen.getByRole('button', { name: /next question/i }))
    expect(screen.getByText(/write an answer before continuing/i)).toBeInTheDocument()

    // Select option and advance to Question 2
    await user.click(screen.getByRole('button', { name: '3/4' }))
    await user.click(screen.getByRole('button', { name: /next question/i }))

    // Question 2 loads with Hard badge
    expect(await screen.findByText('Solve 3x - 7 = 14')).toBeInTheDocument()
    expect(screen.getByText('Hard')).toBeInTheDocument()

    // Type answer and submit
    await user.type(screen.getByPlaceholderText(/type your answer/i), 'x = 7')
    await user.click(screen.getByRole('button', { name: /submit quiz/i }))

    await waitFor(() => {
      expect(mockSubmitQuiz).toHaveBeenCalledWith({
        quiz_id: 'quiz-1',
        attempt_number: 1,
        answers: [
          { question_id: 'q1', answer_content: '3/4' },
          { question_id: 'q2', answer_content: 'x = 7' },
        ],
      })
    })
    expect(await screen.findByText('Results Page')).toBeInTheDocument()
  })

  it('supports navigating back with Previous and persists draft answers in sessionStorage', async () => {
    const user = userEvent.setup()

    mockTakeQuiz.mockResolvedValueOnce({
      quiz: { id: 'quiz-draft', title: 'Draft Test Quiz', status: 'published', due_at: null },
      questions: [
        {
          id: 'q1',
          topic: 'Fractions',
          type: 'short',
          difficulty: 'easy',
          content: 'What is 1/2 + 1/2?',
          options: null,
        },
        {
          id: 'q2',
          topic: 'Algebra',
          type: 'short',
          difficulty: 'medium',
          content: 'Solve 2x = 10',
          options: null,
        },
      ],
    })

    render(
      <MemoryRouter initialEntries={['/student/class/cls-draft/quiz/quiz-draft']}>
        <Routes>
          <Route path="/student/class/:classId/quiz/:quizId" element={<QuizPage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('What is 1/2 + 1/2?')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /previous/i })).not.toBeInTheDocument()

    await user.type(screen.getByPlaceholderText(/type your answer/i), '1')
    await user.click(screen.getByRole('button', { name: /next question/i }))

    expect(await screen.findByText('Solve 2x = 10')).toBeInTheDocument()
    expect(JSON.parse(sessionStorage.getItem('gapmap_quiz_draft_quiz-draft'))).toEqual({ q1: '1' })

    // Navigate back with Previous and confirm Q1 answer is preserved
    await user.click(screen.getByRole('button', { name: /previous/i }))
    expect(await screen.findByText('What is 1/2 + 1/2?')).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/type your answer/i)).toHaveValue('1')
  })

  it('supports 1-4 keyboard shortcuts for MCQ selection and ArrowRight to continue, focusing the next heading', async () => {
    const user = userEvent.setup()

    mockTakeQuiz.mockResolvedValueOnce({
      quiz: { id: 'quiz-kb', title: 'Keyboard Quiz', status: 'published', due_at: null },
      questions: [
        {
          id: 'q1',
          topic: 'Fractions',
          type: 'mcq',
          difficulty: 'easy',
          content: 'Which fraction equals 1/2?',
          options: ['1/4', '2/4', '3/4', '4/4'],
        },
        {
          id: 'q2',
          topic: 'Fractions',
          type: 'short',
          difficulty: 'medium',
          content: 'Simplify 4/8',
          options: null,
        },
      ],
    })

    render(
      <MemoryRouter initialEntries={['/student/class/cls-1/quiz/quiz-kb']}>
        <Routes>
          <Route path="/student/class/:classId/quiz/:quizId" element={<QuizPage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('Which fraction equals 1/2?')).toBeInTheDocument()

    // ArrowRight before answering does not advance
    await user.keyboard('{ArrowRight}')
    expect(screen.getByText('Which fraction equals 1/2?')).toBeInTheDocument()

    // Press "2" to select "2/4", then ArrowRight to advance
    await user.keyboard('2')
    expect(screen.getByRole('button', { name: '2/4' })).toHaveAttribute('aria-pressed', 'true')

    await user.keyboard('{ArrowRight}')
    const nextHeading = await screen.findByRole('heading', { level: 1, name: 'Simplify 4/8' })
    expect(nextHeading).toBeInTheDocument()
    expect(document.activeElement).toBe(nextHeading)
  })

  it('sends attempt_number from /take on submit', async () => {
    const user = userEvent.setup()
    mockTakeQuiz.mockResolvedValueOnce({
      quiz: { id: 'quiz-r', title: 'Retake Quiz', status: 'published', due_at: null },
      attempt_number: 2,
      max_attempts: 3,
      questions: [
        { id: 'q1', topic: 'Fractions', type: 'short', difficulty: 'easy', content: '1 + 1 = ?', options: null },
      ],
    })
    mockSubmitQuiz.mockResolvedValueOnce({ quiz_id: 'quiz-r', total: 1, pending: 1 })

    render(
      <MemoryRouter initialEntries={['/student/class/cls-1/quiz/quiz-r']}>
        <Routes>
          <Route path="/student/class/:classId/quiz/:quizId" element={<QuizPage />} />
          <Route path="/student/class/:classId/quiz/:quizId/results" element={<div>Results Page</div>} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText(/Attempt 2 of 3/i)).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText(/type your answer/i), '2')
    await user.click(screen.getByRole('button', { name: /submit quiz/i }))

    await waitFor(() => {
      expect(mockSubmitQuiz).toHaveBeenCalledWith({
        quiz_id: 'quiz-r',
        attempt_number: 2,
        answers: [{ question_id: 'q1', answer_content: '2' }],
      })
    })
  })

  it('handles 409 from /take with a clear message and link back to class', async () => {
    const err = new Error('No attempts left.')
    err.status = 409
    mockTakeQuiz.mockRejectedValueOnce(err)

    render(
      <MemoryRouter initialEntries={['/student/class/cls-1/quiz/quiz-full']}>
        <Routes>
          <Route path="/student/class/:classId/quiz/:quizId" element={<QuizPage />} />
          <Route path="/student/class/:id" element={<div>Class Page</div>} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('No attempts left.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /back to class/i })).toHaveAttribute(
      'href',
      '/student/class/cls-1'
    )
    expect(screen.getByRole('button', { name: /return to class/i })).toBeInTheDocument()
  })

  it('handles 409 from submitQuiz with a clear message and link back to class', async () => {
    const user = userEvent.setup()
    mockTakeQuiz.mockResolvedValueOnce({
      quiz: { id: 'quiz-409', title: 'Race Quiz', status: 'published', due_at: null },
      attempt_number: 2,
      max_attempts: 2,
      questions: [
        { id: 'q1', topic: 'Fractions', type: 'short', difficulty: 'easy', content: '2 + 2 = ?', options: null },
      ],
    })
    const conflictErr = new Error('Attempt already submitted.')
    conflictErr.status = 409
    mockSubmitQuiz.mockRejectedValueOnce(conflictErr)

    render(
      <MemoryRouter initialEntries={['/student/class/cls-1/quiz/quiz-409']}>
        <Routes>
          <Route path="/student/class/:classId/quiz/:quizId" element={<QuizPage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('2 + 2 = ?')).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText(/type your answer/i), '4')
    await user.click(screen.getByRole('button', { name: /submit quiz/i }))

    expect(await screen.findByText('Attempt already submitted.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /back to class/i })).toHaveAttribute(
      'href',
      '/student/class/cls-1'
    )
  })
})
