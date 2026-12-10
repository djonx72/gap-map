import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import ReportPanel from '../components/insights/ReportPanel.jsx'

function renderPanel(props) {
  return render(
    <MemoryRouter>
      <ReportPanel classId="cls-1" studentCount={8} {...props} />
    </MemoryRouter>
  )
}

const fullSavedReport = {
  id: 'rep-1',
  generated_at: '2026-12-06T04:00:00.000Z',
  group_by: 'topic',
  status: 'ready',
  based_on: { students: 8, analysed_answers: 24 },
  ai_generated: true,
  reason: null,
  headline: 'Fractions denominators need a focused 15-minute reteach.',
  gaps: [
    {
      rank: 1,
      topic: 'Fractions',
      evidence: { accuracy: 0.35, attempts: 10, students_affected: 5 },
      summary: 'Students added denominators directly instead of finding an LCM.',
      suggested_action: 'Model equivalent fractions using fraction strips.',
    },
  ],
  teaching_actions: [
    {
      action: 'Re-teach LCM with visual fraction bars',
      why: 'Directly addresses adding denominators',
      estimated_minutes: 15,
    },
    {
      action: 'Guided pair practice on 3 problems',
      why: 'Builds confidence before independent work',
      estimated_minutes: 10,
    },
  ],
  students_to_check_in_with: [
    { label: 'Student 1', student_id: 'stu-1', full_name: 'Ama Boateng' },
    { label: 'Student 2', student_id: 'stu-2', full_name: null },
  ],
  warmup_question: 'Find 1/2 + 1/4 and explain why the denominator is not 6.',
  stale: false,
  new_analysed_since: 0,
}

describe('ReportPanel', () => {
  it('loads saved report on mount via GET without calling POST, renders full layout, former student unlinked, and warm-up copy', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    const onLoadLatest = vi.fn().mockResolvedValueOnce(fullSavedReport)
    const onGenerate = vi.fn()

    renderPanel({ onLoadLatest, onGenerate })

    expect(await screen.findByText(fullSavedReport.headline)).toBeInTheDocument()
    expect(onLoadLatest).toHaveBeenCalledTimes(1)
    expect(onGenerate).not.toHaveBeenCalled()

    // Ranked gap card
    expect(screen.getByText('Fractions')).toBeInTheDocument()

    // What to teach tomorrow
    expect(screen.getByRole('heading', { name: 'What to teach tomorrow' })).toBeInTheDocument()
    expect(screen.getByText('Re-teach LCM with visual fraction bars')).toBeInTheDocument()
    expect(screen.getByText('Directly addresses adding denominators')).toBeInTheDocument()
    expect(screen.getByText('about 15 minutes')).toBeInTheDocument()

    // Check in with: enrolled student linked, former student plain unlinked text
    expect(screen.getByRole('heading', { name: 'Check in with' })).toBeInTheDocument()
    const amaLink = screen.getByRole('link', { name: 'Ama Boateng' })
    expect(amaLink).toHaveAttribute('href', '/class/cls-1/insights/students/stu-1')
    expect(screen.getByText('Former student')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Former student' })).not.toBeInTheDocument()

    // Warm-up question & copy button
    expect(screen.getByRole('heading', { name: 'Warm-up question' })).toBeInTheDocument()
    expect(screen.getByText(fullSavedReport.warmup_question)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Copy' }))
    expect(writeText).toHaveBeenCalledWith(fullSavedReport.warmup_question)
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument()

    // Fresh report shows no stale badge
    expect(screen.queryByText(/new answers? since this was generated/i)).not.toBeInTheDocument()
    expect(screen.getByText(/24 analysed answers/i)).toBeInTheDocument()
  })

  it('shows Generate report when GET returns { report: null } and never calls POST on mount', async () => {
    const onLoadLatest = vi.fn().mockResolvedValueOnce({ report: null })
    const onGenerate = vi.fn()

    renderPanel({ onLoadLatest, onGenerate })

    expect(await screen.findByRole('button', { name: /generate report/i })).toBeInTheDocument()
    expect(onLoadLatest).toHaveBeenCalledTimes(1)
    expect(onGenerate).not.toHaveBeenCalled()
  })

  it('shows quiet amber stale badge when stale is true and clears it on Regenerate', async () => {
    const user = userEvent.setup()
    const onLoadLatest = vi.fn().mockResolvedValueOnce({
      ...fullSavedReport,
      stale: true,
      new_analysed_since: 4,
    })
    const onGenerate = vi.fn().mockResolvedValueOnce({
      ...fullSavedReport,
      id: 'rep-2',
      headline: 'Updated fractions headline after new submissions.',
      stale: false,
      new_analysed_since: 0,
      based_on: { students: 8, analysed_answers: 28 },
    })

    renderPanel({ onLoadLatest, onGenerate })

    expect(await screen.findByText('4 new answers since this was generated')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /regenerate/i }))
    expect(onGenerate).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Updated fractions headline after new submissions.')).toBeInTheDocument()
    expect(screen.queryByText(/new answers? since this was generated/i)).not.toBeInTheDocument()
    expect(screen.getByText(/28 analysed answers/i)).toBeInTheDocument()
  })

  it('refetches saved report via GET when quizId or groupBy scope changes', async () => {
    const onLoadLatest = vi
      .fn()
      .mockResolvedValueOnce({ ...fullSavedReport, headline: 'All quizzes topic report' })
      .mockResolvedValueOnce({ ...fullSavedReport, headline: 'Quiz 1 concept report', group_by: 'concept' })
    const onGenerate = vi.fn()

    const { rerender } = render(
      <MemoryRouter>
        <ReportPanel
          classId="cls-1"
          quizId=""
          groupBy="topic"
          onLoadLatest={onLoadLatest}
          onGenerate={onGenerate}
          studentCount={8}
        />
      </MemoryRouter>
    )

    expect(await screen.findByText('All quizzes topic report')).toBeInTheDocument()
    expect(onLoadLatest).toHaveBeenCalledTimes(1)

    rerender(
      <MemoryRouter>
        <ReportPanel
          classId="cls-1"
          quizId="qz-1"
          groupBy="concept"
          onLoadLatest={onLoadLatest}
          onGenerate={onGenerate}
          studentCount={8}
        />
      </MemoryRouter>
    )

    await waitFor(() => {
      expect(onLoadLatest).toHaveBeenCalledTimes(2)
    })
    expect(await screen.findByText('Quiz 1 concept report')).toBeInTheDocument()
    expect(onGenerate).not.toHaveBeenCalled()
  })

  it('renders ranked gap cards and data-only fallback notice when ai_generated is false', async () => {
    const user = userEvent.setup()
    const onLoadLatest = vi.fn().mockResolvedValueOnce({ report: null })
    const onGenerate = vi.fn().mockResolvedValueOnce({
      generated_at: '2026-12-06T04:00:00.000Z',
      based_on: { students: 8, analysed_answers: 24 },
      ai_generated: false,
      status: 'fallback',
      reason: null,
      headline: 'Top focus: Fractions (35% accuracy across 8 students).',
      gaps: [
        {
          rank: 1,
          topic: 'Fractions',
          evidence: { accuracy: 0.35, attempts: 10, students_affected: 5 },
          summary: '35% of attempts on Fractions were correct across 8 students.',
          suggested_action: null,
        },
      ],
      teaching_actions: [],
      students_to_check_in_with: [],
      warmup_question: null,
      stale: false,
      new_analysed_since: 0,
    })

    renderPanel({ onLoadLatest, onGenerate })

    await user.click(await screen.findByRole('button', { name: /generate report/i }))

    expect(await screen.findByText('Fractions')).toBeInTheDocument()
    expect(screen.getByText(/data-only summary/i)).toBeInTheDocument()
    expect(screen.getByText(/24 analysed answers/i)).toBeInTheDocument()
  })

  it('shows insufficient_data and no_significant_gaps states cleanly', async () => {
    const user = userEvent.setup()
    const onLoadLatest = vi.fn().mockResolvedValueOnce({ report: null })
    const onGenerate = vi
      .fn()
      .mockResolvedValueOnce({
        generated_at: '2026-12-06T04:00:00.000Z',
        based_on: { students: 1, analysed_answers: 2 },
        ai_generated: false,
        reason: 'insufficient_data',
        gaps: [],
      })
      .mockResolvedValueOnce({
        generated_at: '2026-12-06T04:01:00.000Z',
        based_on: { students: 8, analysed_answers: 24 },
        ai_generated: false,
        reason: 'no_significant_gaps',
        gaps: [],
      })

    renderPanel({ onLoadLatest, onGenerate })

    await user.click(await screen.findByRole('button', { name: /generate report/i }))
    expect((await screen.findAllByText(/isn't enough data yet/i)).length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: /regenerate/i }))
    expect((await screen.findAllByText(/no significant gaps found/i)).length).toBeGreaterThan(0)
  })

  it('shows error banner and allows retrying when generation fails (e.g. 429)', async () => {
    const user = userEvent.setup()
    const onLoadLatest = vi.fn().mockResolvedValueOnce({ report: null })
    const onGenerate = vi.fn().mockRejectedValueOnce(new Error('Rate limit reached'))

    renderPanel({ onLoadLatest, onGenerate })

    await user.click(await screen.findByRole('button', { name: /generate report/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Rate limit reached')
    expect(screen.getByRole('button', { name: /generate report/i })).toBeInTheDocument()
  })
})
