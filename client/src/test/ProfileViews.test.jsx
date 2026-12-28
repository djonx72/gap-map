import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const {
  mockGetMyProfile,
  mockGetClassStudentProfile,
  mockGetStudentDetail,
} = vi.hoisted(() => ({
  mockGetMyProfile: vi.fn(),
  mockGetClassStudentProfile: vi.fn(),
  mockGetStudentDetail: vi.fn(),
}))

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: () => ({
    profile: { full_name: 'Ama Boateng', role: 'student' },
    logout: vi.fn(),
  }),
}))

vi.mock('../services/profileApi.js', () => ({
  getMyProfile: mockGetMyProfile,
  getClassStudentProfile: mockGetClassStudentProfile,
}))

vi.mock('../services/insightsApi.js', () => ({
  getStudentDetail: mockGetStudentDetail,
  retryFailedAnalyses: vi.fn(),
}))

import StudentProfilePage from '../pages/StudentProfilePage.jsx'
import StudentInsightsPage from '../pages/StudentInsightsPage.jsx'

describe('StudentProfilePage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('groups concepts by subject with friendly wording, keeps low-confidence concepts out of gaps, and never renders teacher-only fields', async () => {
    mockGetMyProfile.mockResolvedValueOnce({
      student_id: 'stu-1',
      by_subject: {
        Mathematics: [
          {
            concept_id: 'c-gap',
            name: 'Adding fractions',
            subject: 'Mathematics',
            level: 'gap',
            score: 0.3,
            confidence: 0.8,
            answers: 6,
            last_at: '2026-01-01T10:00:00Z',
            may_stem_from: [
              { concept_id: 'c-pre', name: 'Equivalent fractions', level: 'gap', depth: 1 },
            ],
            // Even if accidentally present, student view must never render these
            root_gaps: ['SECRET TEACHER ROOT GAP'],
            prerequisites: [{ concept_id: 'c-pre', name: 'SECRET TREE NODE', level: 'gap', prerequisites: [] }],
          },
          {
            concept_id: 'c-dev',
            name: 'Ratios',
            subject: 'Mathematics',
            level: 'developing',
            score: 0.65,
            confidence: 0.7,
            answers: 5,
            last_at: '2026-01-02T10:00:00Z',
            may_stem_from: [],
          },
          {
            concept_id: 'c-strong',
            name: 'Place value',
            subject: 'Mathematics',
            level: 'strong',
            score: 0.9,
            confidence: 0.9,
            answers: 8,
            last_at: '2026-01-03T10:00:00Z',
            may_stem_from: [],
          },
        ],
      },
      not_enough_data: [
        {
          concept_id: 'c-thin',
          name: 'Linear equations',
          subject: 'Mathematics',
          level: 'not_enough_data',
          score: null,
          confidence: 0.1,
          answers: 1,
          last_at: '2026-01-04T10:00:00Z',
          may_stem_from: [],
        },
      ],
    })

    render(
      <MemoryRouter initialEntries={['/profile']}>
        <Routes>
          <Route path="/profile" element={<StudentProfilePage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('Your learning profile')).toBeInTheDocument()
    expect(screen.getByText('Worth working on')).toBeInTheDocument()
    expect(screen.getByText('Getting there')).toBeInTheDocument()
    expect(screen.getByText("What you're good at")).toBeInTheDocument()
    expect(
      screen.getByText('Your trouble with Adding fractions may come from Equivalent fractions.')
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Practise this' })).toHaveAttribute(
      'href',
      '/practice?conceptId=c-gap'
    )

    // Low-confidence concept is inside the collapsed <details>, not inside Worth working on
    const details = screen.getByText(/Not enough data yet \(1\)/i).closest('details')
    expect(details).not.toHaveAttribute('open')
    expect(details).toHaveTextContent('Linear equations')

    // Never leaks teacher-only fields
    expect(screen.queryByText('SECRET TEACHER ROOT GAP')).not.toBeInTheDocument()
    expect(screen.queryByText('SECRET TREE NODE')).not.toBeInTheDocument()
  })

  it('shows the empty state when no concept has enough evidence yet', async () => {
    mockGetMyProfile.mockResolvedValueOnce({
      student_id: 'stu-1',
      by_subject: {},
      not_enough_data: [
        { concept_id: 'c1', name: 'Fractions', subject: 'Mathematics', level: 'not_enough_data', score: null },
      ],
    })

    render(
      <MemoryRouter initialEntries={['/profile']}>
        <Routes>
          <Route path="/profile" element={<StudentProfilePage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(
      await screen.findByText('Take a quiz and your profile will start to fill in')
    ).toBeInTheDocument()
  })

  it('shows an error banner with retry when loading fails', async () => {
    mockGetMyProfile.mockRejectedValueOnce(new Error('Network offline'))

    render(
      <MemoryRouter initialEntries={['/profile']}>
        <Routes>
          <Route path="/profile" element={<StudentProfilePage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('Network offline')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
  })
})

describe('StudentInsightsPage Profile tab', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('switches to Profile tab and renders prerequisite tree with level chips, root gaps, and practice exclusion note', async () => {
    mockGetStudentDetail.mockResolvedValueOnce({
      student: { id: 'stu-1', full_name: 'Ama Boateng' },
      summary: { answered_count: 6, analysed_count: 6, overall_accuracy: 0.5 },
      group_by: 'topic',
      topics: [],
      answers: [],
    })

    mockGetClassStudentProfile.mockResolvedValueOnce({
      student_id: 'stu-1',
      by_subject: {
        Mathematics: [
          {
            concept_id: 'c-gap',
            name: 'Adding fractions',
            subject: 'Mathematics',
            level: 'gap',
            score: 0.3,
            confidence: 0.8,
            answers: 6,
            last_at: '2026-01-01T10:00:00Z',
            may_stem_from: [{ concept_id: 'c-p1', name: 'Equivalent fractions', level: 'developing', depth: 1 }],
            root_gaps: ['Added denominators directly'],
            prerequisites: [
              {
                concept_id: 'c-p1',
                name: 'Equivalent fractions',
                subject: 'Mathematics',
                level: 'developing',
                prerequisites: [
                  {
                    concept_id: 'c-p2',
                    name: 'Multiplication facts',
                    subject: 'Mathematics',
                    level: 'gap',
                    prerequisites: [],
                  },
                ],
              },
            ],
          },
        ],
      },
      not_enough_data: [],
    })

    render(
      <MemoryRouter initialEntries={['/class/cls-1/insights/students/stu-1']}>
        <Routes>
          <Route path="/class/:classId/insights/students/:studentId" element={<StudentInsightsPage />} />
        </Routes>
      </MemoryRouter>
    )

    const profileTab = await screen.findByRole('tab', { name: 'Profile' })
    fireEvent.click(profileTab)

    expect(
      await screen.findByText(/Practice activity is not included/i)
    ).toBeInTheDocument()
    expect(screen.getByText('Added denominators directly')).toBeInTheDocument()
    expect(screen.getByText('Prerequisite chain')).toBeInTheDocument()
    expect(screen.getByText('Equivalent fractions')).toBeInTheDocument()
    expect(screen.getByText('Multiplication facts')).toBeInTheDocument()
  })
})
