import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const {
  mockGetClassById,
  mockUpdateClass,
  mockDeleteClass,
  mockRemoveStudent,
  mockListQuizzes,
  mockCreateQuiz,
  mockDeleteQuiz,
  mockGetClassQuestions,
  mockUpdateQuestion,
  mockDeleteQuestion,
  mockDuplicateQuestion,
  mockGetRoster,
  mockGetConcepts,
} = vi.hoisted(() => ({
  mockGetClassById: vi.fn(),
  mockUpdateClass: vi.fn(),
  mockDeleteClass: vi.fn(),
  mockRemoveStudent: vi.fn(),
  mockListQuizzes: vi.fn(),
  mockCreateQuiz: vi.fn(),
  mockDeleteQuiz: vi.fn(),
  mockGetClassQuestions: vi.fn(),
  mockUpdateQuestion: vi.fn(),
  mockDeleteQuestion: vi.fn(),
  mockDuplicateQuestion: vi.fn(),
  mockGetRoster: vi.fn(),
  mockGetConcepts: vi.fn(),
}))

vi.mock('../services/classApi.js', () => ({
  getClassById: mockGetClassById,
  updateClass: mockUpdateClass,
  deleteClass: mockDeleteClass,
  removeStudent: mockRemoveStudent,
  getClassAnalysisHealth: vi.fn().mockResolvedValue({
    counts: { pending: 0, processing: 0, failed: 0 },
    ai: { state: 'ok', since: null, retryAt: null, consecutiveFailures: 0 },
    last_error: null,
    healthy: true,
  }),
  retryClassAnalyses: vi.fn().mockResolvedValue({ requeued: 0 }),
}))

vi.mock('../services/quizApi.js', () => ({
  listQuizzes: mockListQuizzes,
  createQuiz: mockCreateQuiz,
  deleteQuiz: mockDeleteQuiz,
}))

vi.mock('../services/questionApi.js', () => ({
  getClassQuestions: mockGetClassQuestions,
  updateQuestion: mockUpdateQuestion,
  deleteQuestion: mockDeleteQuestion,
  duplicateQuestion: mockDuplicateQuestion,
}))

vi.mock('../services/insightsApi.js', () => ({
  getRoster: mockGetRoster,
}))

vi.mock('../services/conceptApi.js', () => ({
  getConcepts: mockGetConcepts,
}))

import ClassDashboardPage from '../pages/ClassDashboardPage.jsx'

function renderDashboard() {
  return render(
    <MemoryRouter initialEntries={['/class/cls-1']}>
      <Routes>
        <Route path="/class/:id" element={<ClassDashboardPage />} />
        <Route path="/teacher-dashboard" element={<div>Teacher Dashboard Landing</div>} />
      </Routes>
    </MemoryRouter>
  )
}

describe('ClassDashboardPage', () => {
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
    mockGetConcepts.mockResolvedValue({ subject: 'Mathematics', concepts: [] })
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

  it('gates Delete class behind exact typed class name, explains impact, and navigates to teacher dashboard', async () => {
    const user = userEvent.setup()
    mockDeleteClass.mockResolvedValueOnce(null)

    renderDashboard()
    await screen.findByText('JHS 2A Maths')

    await user.click(screen.getByRole('button', { name: 'Delete class' }))
    const dialog = screen.getByRole('dialog', { name: 'Delete class' })
    expect(
      within(dialog).getByText('Students lose access. Results are kept but hidden.')
    ).toBeInTheDocument()

    const confirmBtn = within(dialog).getByRole('button', { name: 'Delete class' })
    expect(confirmBtn).toBeDisabled()

    const input = within(dialog).getByRole('textbox')
    await user.type(input, 'jhs 2a maths') // wrong case -> still disabled
    expect(confirmBtn).toBeDisabled()

    await user.clear(input)
    await user.type(input, 'JHS 2A Maths') // exact match -> enabled
    expect(confirmBtn).not.toBeDisabled()

    await user.click(confirmBtn)
    expect(mockDeleteClass).toHaveBeenCalledWith({ classId: 'cls-1' })
    expect(await screen.findByText('Teacher Dashboard Landing')).toBeInTheDocument()
  })

  it('disables subject field with muted reason when PATCH /classes/:id returns 409', async () => {
    const user = userEvent.setup()
    const conflictErr = new Error("The subject can't change once students have submitted answers.")
    conflictErr.status = 409
    mockUpdateClass.mockRejectedValueOnce(conflictErr)

    renderDashboard()
    await screen.findByText('JHS 2A Maths')

    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit class' })
    const subjectInput = within(dialog).getByLabelText(/Subject/i)
    await user.clear(subjectInput)
    await user.type(subjectInput, 'Integrated Science')
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))

    expect(
      await within(dialog).findByText("The subject can't change once students have submitted answers.")
    ).toBeInTheDocument()
    expect(within(dialog).getByLabelText(/Subject/i)).toBeDisabled()
  })

  it('locks structural fields on used question edit (409) and supports Duplicate instead + Delete with published warning', async () => {
    const user = userEvent.setup()
    mockGetClassQuestions.mockResolvedValue([
      {
        id: 'q-1',
        topic: 'Fractions',
        type: 'short',
        difficulty: 'medium',
        content: 'Compute 1/2 + 1/4',
        correct_answer: '3/4',
        options: null,
        explanation: null,
        concept_id: null,
      },
    ])
    const lockedErr = new Error(
      'This question has been used. Duplicate it to change the answer, options, type or concept.'
    )
    lockedErr.status = 409
    mockUpdateQuestion.mockRejectedValueOnce(lockedErr)
    mockDuplicateQuestion.mockResolvedValueOnce({ id: 'q-copy', topic: 'Fractions' })
    mockDeleteQuestion.mockResolvedValueOnce({
      deleted: true,
      id: 'q-1',
      warning: 'This question belonged to a published or closed quiz.',
    })

    renderDashboard()
    await screen.findByText('Compute 1/2 + 1/4')

    // Click Edit on QuestionCard
    await user.click(screen.getAllByRole('button', { name: 'Edit' })[1])
    const editDialog = screen.getByRole('dialog', { name: 'Edit question' })
    const answerBox = within(editDialog).getByLabelText('Correct answer')
    await user.clear(answerBox)
    await user.type(answerBox, '2/4')
    await user.click(within(editDialog).getByRole('button', { name: 'Save changes' }))

    // 409 locks structural fields and shows Duplicate instead
    expect(
      await within(editDialog).findByText(
        'Used in a published quiz or already answered. Duplicate this question to change them.'
      )
    ).toBeInTheDocument()
    expect(within(editDialog).getByLabelText('Correct answer')).toBeDisabled()

    await user.click(within(editDialog).getByRole('button', { name: 'Duplicate instead' }))
    expect(mockDuplicateQuestion).toHaveBeenCalledWith({ questionId: 'q-1' })

    // Delete question shows confirm dialog and surfaces published-quiz warning afterwards
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    const delDialog = screen.getByRole('dialog', { name: 'Delete question' })
    await user.click(within(delDialog).getByRole('button', { name: 'Delete question' }))

    expect(mockDeleteQuestion).toHaveBeenCalledWith({ questionId: 'q-1' })
    expect(
      await screen.findByText('This question belonged to a published or closed quiz.')
    ).toBeInTheDocument()
  })

  it('removes a student from the roster with confirm dialog and renders ErrorBanner on failure', async () => {
    const user = userEvent.setup()
    mockGetRoster
      .mockResolvedValueOnce({
        quizzes: [],
        students: [{ id: 's1', full_name: 'Kofi Mensah', joined_at: '2026-05-01T10:00:00Z', quizzes: [] }],
      })
      .mockResolvedValueOnce({ quizzes: [], students: [] })

    mockRemoveStudent
      .mockRejectedValueOnce(new Error('Network error removing student'))
      .mockResolvedValueOnce(null)

    renderDashboard()
    await screen.findByText('JHS 2A Maths')

    await user.click(screen.getByRole('radio', { name: 'Students' }))
    await screen.findByText('Kofi Mensah')

    await user.click(screen.getByRole('button', { name: 'Remove' }))
    const dialog = screen.getByRole('dialog', { name: 'Remove Kofi Mensah?' })
    expect(
      within(dialog).getByText(
        'They lose access now but can rejoin with the class code. Their past answers are kept.'
      )
    ).toBeInTheDocument()

    // First click fails -> ErrorBanner rendered inside dialog
    await user.click(within(dialog).getByRole('button', { name: 'Remove student' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Network error removing student'
    )

    // Retry succeeds -> dialog closes and roster refreshes to empty state
    await user.click(within(dialog).getByRole('button', { name: 'Remove student' }))
    expect(mockRemoveStudent).toHaveBeenCalledWith({ classId: 'cls-1', studentId: 's1' })
    expect(
      await screen.findByText('No students have joined yet. Share the class code.')
    ).toBeInTheDocument()
  })
})
