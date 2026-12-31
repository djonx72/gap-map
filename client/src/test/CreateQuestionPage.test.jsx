import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const { mockGetClassById, mockGetConcepts, mockCreateQuestion } = vi.hoisted(() => ({
  mockGetClassById: vi.fn(),
  mockGetConcepts: vi.fn(),
  mockCreateQuestion: vi.fn(),
}))

vi.mock('../services/classApi.js', () => ({
  getClassById: mockGetClassById,
}))

vi.mock('../services/conceptApi.js', () => ({
  getConcepts: mockGetConcepts,
}))

vi.mock('../services/questionApi.js', () => ({
  createQuestion: mockCreateQuestion,
}))

import CreateQuestionPage from '../pages/CreateQuestionPage.jsx'

function renderCreateQuestion() {
  return render(
    <MemoryRouter initialEntries={['/class/cls-1/create-question']}>
      <Routes>
        <Route path="/class/:id/create-question" element={<CreateQuestionPage />} />
        <Route path="/class/:id" element={<div>Class Dashboard</div>} />
      </Routes>
    </MemoryRouter>
  )
}

describe('CreateQuestionPage concept selector', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows the optional concept field and teacher-add input when no concepts are seeded', async () => {
    mockGetClassById.mockResolvedValueOnce({
      id: 'cls-1',
      name: 'JHS 2A History',
      subject: 'History',
      class_level: 'jhs_2',
    })
    mockGetConcepts.mockResolvedValueOnce({
      subject: null,
      concepts: [],
    })

    renderCreateQuestion()

    await screen.findByText('JHS 2A History')
    await waitFor(() => {
      expect(mockGetConcepts).toHaveBeenCalledWith({ subject: 'History', class_level: 'jhs_2' })
    })

    expect(screen.getByRole('combobox', { name: 'Concept (optional)' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Not sure, let the AI work it out' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'New concept name' })).toBeInTheDocument()
  })

  it('renders the Concept select grouped by parent with the empty fallback option when concepts exist', async () => {
    mockGetClassById.mockResolvedValueOnce({
      id: 'cls-1',
      name: 'JHS 2A Maths',
      subject: 'Maths',
      class_level: 'jhs_2',
    })
    mockGetConcepts.mockResolvedValueOnce({
      subject: 'Mathematics',
      concepts: [
        { id: 'p-1', name: 'Number', description: null, parent_id: null, grade_band: 'JHS 1–3' },
        { id: 'c-1', name: 'Adding and subtracting fractions', description: null, parent_id: 'p-1', grade_band: 'JHS 1' },
      ],
    })

    renderCreateQuestion()

    const select = await screen.findByRole('combobox', { name: 'Concept (optional)' })
    expect(select).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Not sure, let the AI work it out' })).toBeInTheDocument()
    expect(await screen.findByRole('option', { name: 'Adding and subtracting fractions' })).toBeInTheDocument()
  })
})
