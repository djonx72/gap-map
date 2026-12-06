import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const { mockGetQuizQuestions, mockSubmitQuiz } = vi.hoisted(() => ({
  mockGetQuizQuestions: vi.fn(),
  mockSubmitQuiz: vi.fn(),
}))

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: () => ({
    profile: { full_name: 'Ama Boateng', role: 'student' },
    logout: vi.fn(),
  }),
}))

vi.mock('../services/submissionApi.js', () => ({
  getQuizQuestions: mockGetQuizQuestions,
  submitQuiz: mockSubmitQuiz,
}))

import QuizPage from '../pages/QuizPage.jsx'

describe('QuizPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
  })

  it('renders the true DifficultyBadge level, validates non-empty answers, and submits the quiz', async () => {
    const user = userEvent.setup()

    mockGetQuizQuestions.mockResolvedValueOnce([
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
    ])

    mockSubmitQuiz.mockResolvedValueOnce({
      results: [{ question_id: 'q1', is_correct: true }],
    })

    render(
      <MemoryRouter initialEntries={['/student/class/cls-1/quiz']}>
        <Routes>
          <Route path="/student/class/:id/quiz" element={<QuizPage />} />
          <Route path="/student/class/:id/results" element={<div>Results Page</div>} />
        </Routes>
      </MemoryRouter>
    )

    // Question 1 loads with Easy badge (regression check for the difficulty -> level prop fix)
    expect(await screen.findByText('What is 1/2 + 1/4?')).toBeInTheDocument()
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

    mockGetQuizQuestions.mockResolvedValueOnce([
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
    ])

    render(
      <MemoryRouter initialEntries={['/student/class/cls-draft/quiz']}>
        <Routes>
          <Route path="/student/class/:id/quiz" element={<QuizPage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('What is 1/2 + 1/2?')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /previous/i })).not.toBeInTheDocument()

    await user.type(screen.getByPlaceholderText(/type your answer/i), '1')
    await user.click(screen.getByRole('button', { name: /next question/i }))

    expect(await screen.findByText('Solve 2x = 10')).toBeInTheDocument()
    expect(JSON.parse(sessionStorage.getItem('gapmap_quiz_draft_cls-draft'))).toEqual({ q1: '1' })

    // Navigate back with Previous and confirm Q1 answer is preserved
    await user.click(screen.getByRole('button', { name: /previous/i }))
    expect(await screen.findByText('What is 1/2 + 1/2?')).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/type your answer/i)).toHaveValue('1')
  })
})
