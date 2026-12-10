import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const { mockGetDashboard, mockGenerateReport, mockRetryFailedAnalyses } = vi.hoisted(() => ({
  mockGetDashboard: vi.fn(),
  mockGenerateReport: vi.fn(),
  mockRetryFailedAnalyses: vi.fn(),
}))

vi.mock('../hooks/useAuth.js', () => ({
  useAuth: () => ({
    profile: { full_name: 'Ms. Osei', role: 'teacher' },
    logout: vi.fn(),
  }),
}))

vi.mock('../services/insightsApi.js', () => ({
  getDashboard: mockGetDashboard,
  generateReport: mockGenerateReport,
  retryFailedAnalyses: mockRetryFailedAnalyses,
}))

import ClassInsightsPage from '../pages/ClassInsightsPage.jsx'

describe('ClassInsightsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('loads overview and heatmap in a single getDashboard call and shows pending notice when needed', async () => {
    mockGetDashboard.mockResolvedValueOnce({
      overview: {
        class: { id: 'cls-1', name: 'JHS 2A Maths', subject: 'Mathematics' },
        student_count: 2,
        question_count: 3,
        students_with_submissions: 2,
        completed_students: 1,
        total_analysed_answers: 4,
        pending_analysis_count: 2,
        class_accuracy: 0.75,
        students_needing_attention: 1,
      },
      heatmap: {
        topics: [{ key: 'fractions', label: 'Fractions', question_count: 3 }],
        students: [
          {
            id: 's1',
            full_name: 'Ama Boateng',
            answered_count: 3,
            overall_accuracy: 0.33,
            cells: { fractions: { attempts: 3, correct: 1, accuracy: 0.33, level: 'critical' } },
          },
        ],
        thresholds: { strong: 0.8, weak: 0.5 },
        pending_analysis_count: 2,
      },
    })

    render(
      <MemoryRouter initialEntries={['/class/cls-1/insights']}>
        <Routes>
          <Route path="/class/:classId/insights" element={<ClassInsightsPage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('JHS 2A Maths')).toBeInTheDocument()
    expect(mockGetDashboard).toHaveBeenCalledTimes(1)
    expect(mockGetDashboard).toHaveBeenCalledWith({ classId: 'cls-1' })
    expect(screen.getByText(/2 answers are still awaiting analysis/i)).toBeInTheDocument()
    expect(screen.getByText('Ama Boateng')).toBeInTheDocument()

    mockRetryFailedAnalyses.mockResolvedValueOnce({ requeued: 2 })
    fireEvent.click(screen.getByRole('button', { name: /retry analysis/i }))
    expect(mockRetryFailedAnalyses).toHaveBeenCalledWith({ classId: 'cls-1' })
    expect(await screen.findByText(/Requeued 2 failed answers for analysis/i)).toBeInTheDocument()
  })
})
