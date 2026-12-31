import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const {
  mockGetQuiz,
  mockUpdateQuiz,
  mockGetClassQuestions,
  mockGetClassById,
  mockListQuizzes,
} = vi.hoisted(() => ({
  mockGetQuiz: vi.fn(),
  mockUpdateQuiz: vi.fn(),
  mockGetClassQuestions: vi.fn(),
  mockGetClassById: vi.fn(),
  mockListQuizzes: vi.fn(),
}))

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: () => ({
    profile: { full_name: 'Ms. Osei', role: 'teacher' },
    logout: vi.fn(),
  }),
}))

vi.mock('../components/feedback/index.js', () => ({
  useToast: () => ({
    toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() },
  }),
  useDelayedLoading: (loading) => loading,
}))

vi.mock('../services/quizApi.js', () => ({
  getQuiz: mockGetQuiz,
  updateQuiz: mockUpdateQuiz,
  deleteQuiz: vi.fn(),
  addQuestionToQuiz: vi.fn(),
  removeQuestionFromQuiz: vi.fn(),
  listQuizzes: mockListQuizzes,
}))

vi.mock('../services/questionApi.js', () => ({
  getClassQuestions: mockGetClassQuestions,
}))

vi.mock('../services/classApi.js', () => ({
  getClassById: mockGetClassById,
}))

import QuizEditorPage from '../pages/QuizEditorPage.jsx'
import StudentClassView from '../pages/StudentClassView.jsx'

describe('Retake UI', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('QuizEditorPage saves max_attempts and show_correct_after via updateQuiz', async () => {
    const user = userEvent.setup()

    mockGetQuiz.mockResolvedValue({
      id: 'quiz-1',
      title: 'Fractions Quiz',
      status: 'draft',
      due_at: null,
      max_attempts: 2,
      show_correct_after: 'closed',
      questions: [],
    })
    mockGetClassQuestions.mockResolvedValue([])
    mockUpdateQuiz.mockResolvedValue({ id: 'quiz-1' })

    render(
      <MemoryRouter initialEntries={['/class/cls-1/quizzes/quiz-1']}>
        <Routes>
          <Route path="/class/:classId/quizzes/:quizId" element={<QuizEditorPage />} />
        </Routes>
      </MemoryRouter>
    )

    const attemptsSelect = await screen.findByLabelText('Attempts allowed')
    const showCorrectSelect = screen.getByLabelText('Show correct answers')

    await waitFor(() => {
      expect(attemptsSelect).toHaveValue('2')
    })
    expect(showCorrectSelect).toHaveValue('closed')

    await user.selectOptions(attemptsSelect, '3')
    await user.selectOptions(showCorrectSelect, 'submitted')
    await user.click(screen.getByRole('button', { name: /save details/i }))

    await waitFor(() => {
      expect(mockUpdateQuiz).toHaveBeenCalledWith({
        quizId: 'quiz-1',
        title: 'Fractions Quiz',
        due_at: null,
        max_attempts: 3,
        show_correct_after: 'submitted',
        followups_enabled: true,
      })
    })
  })

  it('StudentClassView shows Attempt X of Y, Retake when allowed, and No attempts left when exhausted', async () => {
    mockGetClassById.mockResolvedValue({
      id: 'cls-1',
      name: 'JHS 2A Maths',
      subject: 'Mathematics',
      teacher_name: 'Ms. Osei',
    })
    mockListQuizzes.mockResolvedValue([
      {
        id: 'q-retake',
        title: 'Retake Allowed Quiz',
        status: 'published',
        due_at: null,
        question_count: 4,
        answered_count: 4,
        submitted_count: 4,
        pending_count: 0,
        completed: true,
        attempts_used: 2,
        max_attempts: 3,
        can_retake: true,
      },
      {
        id: 'q-done',
        title: 'Exhausted Quiz',
        status: 'published',
        due_at: null,
        question_count: 4,
        answered_count: 4,
        submitted_count: 4,
        pending_count: 0,
        completed: true,
        attempts_used: 2,
        max_attempts: 2,
        can_retake: false,
      },
    ])

    render(
      <MemoryRouter initialEntries={['/student/class/cls-1']}>
        <Routes>
          <Route path="/student/class/:id" element={<StudentClassView />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText(/Attempt 2 of 3/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retake' })).toBeInTheDocument()
    expect(screen.getByText(/Attempt 2 of 2/i)).toBeInTheDocument()
    expect(screen.getByText('No attempts left')).toBeInTheDocument()
  })
})
