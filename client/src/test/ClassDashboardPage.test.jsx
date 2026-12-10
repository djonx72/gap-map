import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const {
  mockGetClassById,
  mockListQuizzes,
  mockGetClassQuestions,
  mockGetRoster,
} = vi.hoisted(() => ({
  mockGetClassById: vi.fn(),
  mockListQuizzes: vi.fn(),
  mockGetClassQuestions: vi.fn(),
  mockGetRoster: vi.fn(),
}))

vi.mock('../services/classApi.js', () => ({
  getClassById: mockGetClassById,
}))

vi.mock('../services/quizApi.js', () => ({
  listQuizzes: mockListQuizzes,
  createQuiz: vi.fn(),
}))

vi.mock('../services/questionApi.js', () => ({
  getClassQuestions: mockGetClassQuestions,
}))

vi.mock('../services/insightsApi.js', () => ({
  getRoster: mockGetRoster,
}))

import ClassDashboardPage from '../pages/ClassDashboardPage.jsx'

function renderDashboard() {
  return render(
    <MemoryRouter initialEntries={['/class/cls-1']}>
      <Routes>
        <Route path="/class/:id" element={<ClassDashboardPage />} />
      </Routes>
    </MemoryRouter>
  )
}

describe('ClassDashboardPage Students roster tab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetClassById.mockResolvedValue({
      id: 'cls-1',
      name: 'JHS 2A Maths',
      subject: 'Mathematics',
      class_code: 'ABC234',
    })
    mockListQuizzes.mockResolvedValue([])
    mockGetClassQuestions.mockResolvedValue([])
  })

  it('switches to Students tab and renders roster with Completed, In progress, Not started, and Overdue chips', async () => {
    const user = userEvent.setup()
    mockGetRoster.mockResolvedValueOnce({
      quizzes: [
        { quiz_id: 'q1', title: 'Quiz 1', status: 'published', due_at: null, question_count: 2 },
      ],
      students: [
        {
          id: 's1',
          full_name: 'Ama Boateng',
          joined_at: '2026-05-01T10:00:00Z',
          quizzes: [
            { quiz_id: 'q1', title: 'Quiz 1', completed: true, overdue: false, submitted_count: 2 },
            { quiz_id: 'q2', title: 'Quiz 2', completed: false, overdue: true, submitted_count: 0 },
            { quiz_id: 'q3', title: 'Quiz 3', completed: false, overdue: false, submitted_count: 1 },
            { quiz_id: 'q4', title: 'Quiz 4', completed: false, overdue: false, submitted_count: 0 },
          ],
        },
      ],
    })

    renderDashboard()

    await screen.findByText('JHS 2A Maths')
    await user.click(screen.getByRole('radio', { name: 'Students' }))

    expect(await screen.findByText('Ama Boateng')).toBeInTheDocument()
    expect(screen.getByText('Completed')).toBeInTheDocument()
    expect(screen.getByText('Overdue')).toBeInTheDocument()
    expect(screen.getByText('In progress')).toBeInTheDocument()
    expect(screen.getByText('Not started')).toBeInTheDocument()
  })

  it('shows empty state when no students have joined', async () => {
    const user = userEvent.setup()
    mockGetRoster.mockResolvedValueOnce({ quizzes: [], students: [] })

    renderDashboard()

    await screen.findByText('JHS 2A Maths')
    await user.click(screen.getByRole('radio', { name: 'Students' }))

    expect(
      await screen.findByText('No students have joined yet. Share the class code.')
    ).toBeInTheDocument()
  })
})
