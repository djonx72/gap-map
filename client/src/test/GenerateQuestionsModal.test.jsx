import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const {
  mockGetConcepts,
  mockGenerateQuestions,
  mockSaveQuestionBatch,
  mockToastSuccess,
} = vi.hoisted(() => ({
  mockGetConcepts: vi.fn(),
  mockGenerateQuestions: vi.fn(),
  mockSaveQuestionBatch: vi.fn(),
  mockToastSuccess: vi.fn(),
}))

vi.mock('../components/feedback/index.js', () => ({
  useToast: () => ({
    toast: { success: mockToastSuccess, info: vi.fn(), error: vi.fn() },
  }),
}))

vi.mock('../services/conceptApi.js', () => ({
  getConcepts: mockGetConcepts,
}))

vi.mock('../services/questionApi.js', () => ({
  generateQuestions: mockGenerateQuestions,
  saveQuestionBatch: mockSaveQuestionBatch,
}))

import GenerateQuestionsModal from '../components/dashboard/GenerateQuestionsModal.jsx'
import QuestionCard from '../components/dashboard/QuestionCard.jsx'

describe('GenerateQuestionsModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetConcepts.mockResolvedValue({
      subject: 'Mathematics',
      concepts: [
        { id: 'c-parent', name: 'Fractions', parent_id: null },
        { id: 'c-child', name: 'Adding fractions', parent_id: 'c-parent' },
      ],
    })
  })

  it('starts mismatch cards unselected, supports edit-before-save, regenerate-one avoid payload, and add-to-quiz', async () => {
    const user = userEvent.setup()
    const onSaved = vi.fn()
    const onClose = vi.fn()

    mockGenerateQuestions
      .mockResolvedValueOnce({
        dropped: 1,
        ai_available: true,
        drafts: [
          {
            draft_id: 'd-1',
            type: 'short',
            difficulty: 'medium',
            content: 'What is 1/2 + 1/4?',
            options: null,
            correct_answer: '3/4',
            explanation: 'Use common denominator 4.',
            concept_id: 'c-parent',
            check: { status: 'verified', note: 'Matched.' },
          },
          {
            draft_id: 'd-2',
            type: 'short',
            difficulty: 'medium',
            content: 'What is 2 + 2?',
            options: null,
            correct_answer: '5',
            explanation: 'Check me.',
            concept_id: 'c-parent',
            check: { status: 'mismatch', note: 'Solver returned 4.' },
          },
        ],
      })
      .mockResolvedValueOnce({
        dropped: 0,
        ai_available: true,
        drafts: [
          {
            draft_id: 'd-3',
            type: 'short',
            difficulty: 'medium',
            content: 'What is 3 + 5?',
            options: null,
            correct_answer: '8',
            explanation: 'Add directly.',
            concept_id: 'c-parent',
            check: { status: 'verified', note: 'Matched.' },
          },
        ],
      })

    mockSaveQuestionBatch.mockResolvedValueOnce({
      questions: [{ id: 'q-new' }],
      quiz_attached: true,
      quiz_error: null,
    })

    render(
      <GenerateQuestionsModal
        open
        onClose={onClose}
        classId="cls-1"
        classSubject="Mathematics"
        classLevel="JHS 1"
        draftQuizzes={[{ id: 'qz-draft', title: 'Draft Quiz 1', status: 'draft' }]}
        onSaved={onSaved}
      />
    )

    expect(
      await screen.findByText('AI-written answers must be checked before you use them.')
    ).toBeInTheDocument()
    expect(screen.getByText('Notes are treated as plain text.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /generate drafts/i }))

    expect(await screen.findByText('Verified')).toBeInTheDocument()
    expect(screen.getByText('Please check this one')).toBeInTheDocument()
    expect(screen.getByText(/1 draft was dropped automatically/i)).toBeInTheDocument()

    const checkboxes = screen.getAllByRole('checkbox', { name: /select draft:/i })
    expect(checkboxes[0]).toBeChecked()
    expect(checkboxes[1]).not.toBeChecked() // mismatch starts unselected

    // Edit first draft before saving
    const editButtons = screen.getAllByRole('button', { name: 'Edit' })
    await user.click(editButtons[0])
    const contentInput = screen.getByLabelText('Edit draft content')
    await user.clear(contentInput)
    await user.type(contentInput, 'Edited stem 1/2 + 1/4')
    await user.click(screen.getByRole('button', { name: 'Done' }))

    // Regenerate the second draft -> count 1 and sends visible draft stems in avoid
    const regenButtons = screen.getAllByRole('button', { name: 'Regenerate this one' })
    await user.click(regenButtons[1])

    await waitFor(() => {
      expect(mockGenerateQuestions).toHaveBeenLastCalledWith(
        expect.objectContaining({
          count: 1,
          avoid: ['Edited stem 1/2 + 1/4', 'What is 2 + 2?'],
        })
      )
    })

    expect(await screen.findByText('What is 3 + 5?')).toBeInTheDocument()

    // Select draft quiz and save selected
    await user.selectOptions(screen.getByLabelText('Add to quiz (optional)'), 'qz-draft')
    await user.click(screen.getByRole('button', { name: 'Save selected' }))

    await waitFor(() => {
      expect(mockSaveQuestionBatch).toHaveBeenCalledWith(
        expect.objectContaining({
          class_id: 'cls-1',
          quiz_id: 'qz-draft',
          questions: expect.arrayContaining([
            expect.objectContaining({ content: 'Edited stem 1/2 + 1/4' }),
            expect.objectContaining({ content: 'What is 3 + 5?' }),
          ]),
        })
      )
    })
    expect(mockToastSuccess).toHaveBeenCalled()
    expect(onSaved).toHaveBeenCalled()
  })

  it('shows 503 busy error with a Retry button', async () => {
    const user = userEvent.setup()
    const busyErr = new Error('AI is busy right now. Please try again in a moment.')
    busyErr.status = 503
    mockGenerateQuestions.mockRejectedValueOnce(busyErr)

    render(
      <GenerateQuestionsModal
        open
        onClose={vi.fn()}
        classId="cls-1"
        classSubject="Mathematics"
        draftQuizzes={[]}
      />
    )

    expect(await screen.findByLabelText('Concept')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /generate drafts/i }))

    expect(await screen.findByText('AI is busy right now. Please try again in a moment.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })

  it('renders AI-drafted badge on QuestionCard when ai_generated is true', () => {
    render(
      <QuestionCard
        type="short"
        difficulty="easy"
        topic="Fractions"
        ai_generated
        contentPreview="1/2 + 1/2 = ?"
        correct_answer="1"
      />
    )
    expect(screen.getByText('AI-drafted')).toBeInTheDocument()
  })
})
