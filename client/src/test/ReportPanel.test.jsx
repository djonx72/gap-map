import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ReportPanel from '../components/insights/ReportPanel.jsx'

describe('ReportPanel', () => {
  it('renders ranked gap cards and data-only fallback notice when ai_generated is false', async () => {
    const user = userEvent.setup()
    const onGenerate = vi.fn().mockResolvedValueOnce({
      generated_at: '2026-12-06T04:00:00.000Z',
      based_on: { students: 8, analysed_answers: 24 },
      ai_generated: false,
      reason: null,
      gaps: [
        {
          rank: 1,
          topic: 'Fractions',
          evidence: { accuracy: 0.35, attempts: 10, students_affected: 5 },
          summary: '35% of attempts on Fractions were correct across 8 students.',
          suggested_action: null,
        },
      ],
    })

    render(<ReportPanel classId="cls-1" onGenerate={onGenerate} studentCount={8} />)

    await user.click(screen.getByRole('button', { name: /generate report/i }))

    expect(await screen.findByText('Fractions')).toBeInTheDocument()
    expect(screen.getByText(/data-only summary/i)).toBeInTheDocument()
    expect(screen.getByText(/24 analysed answers/i)).toBeInTheDocument()
  })

  it('shows insufficient_data and no_significant_gaps states cleanly', async () => {
    const user = userEvent.setup()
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

    render(<ReportPanel classId="cls-1" onGenerate={onGenerate} studentCount={8} />)

    await user.click(screen.getByRole('button', { name: /generate report/i }))
    expect((await screen.findAllByText(/isn't enough data yet/i)).length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: /regenerate/i }))
    expect((await screen.findAllByText(/no significant gaps found/i)).length).toBeGreaterThan(0)
  })

  it('shows error banner and allows retrying when generation fails', async () => {
    const user = userEvent.setup()
    const onGenerate = vi.fn().mockRejectedValueOnce(new Error('Rate limit reached'))

    render(<ReportPanel classId="cls-1" onGenerate={onGenerate} studentCount={8} />)

    await user.click(screen.getByRole('button', { name: /generate report/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Rate limit reached')
    expect(screen.getByRole('button', { name: /generate report/i })).toBeInTheDocument()
  })
})
