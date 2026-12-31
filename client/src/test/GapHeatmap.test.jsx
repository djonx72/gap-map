import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import GapHeatmap from '../components/insights/GapHeatmap.jsx'

const sampleHeatmap = {
  topics: [
    { key: 'fractions', label: 'Fractions', question_count: 2 },
    { key: 'algebra', label: 'Algebra', question_count: 2 },
  ],
  thresholds: { strong: 0.8, weak: 0.5 },
  pending_analysis_count: 0,
  students: [
    {
      id: 's1',
      full_name: 'Alice Owusu',
      answered_count: 4,
      overall_accuracy: 1.0,
      cells: {
        fractions: { attempts: 2, correct: 2, accuracy: 1.0, level: 'strong' },
        algebra: { attempts: 2, correct: 2, accuracy: 1.0, level: 'strong' },
      },
    },
    {
      id: 's2',
      full_name: 'Kwame Mensah',
      answered_count: 4,
      overall_accuracy: 0.25,
      cells: {
        fractions: { attempts: 2, correct: 0, accuracy: 0, level: 'critical' },
        algebra: { attempts: 2, correct: 1, accuracy: 0.5, level: 'weak' },
      },
    },
    {
      id: 's3',
      full_name: 'Zara Tetteh',
      answered_count: 0,
      overall_accuracy: null,
      cells: {
        fractions: { attempts: 0, correct: 0, accuracy: null, level: 'none' },
        algebra: { attempts: 0, correct: 0, accuracy: null, level: 'none' },
      },
    },
  ],
}

describe('GapHeatmap', () => {
  it('renders students sorted alphabetically by default and re-sorts by Needs attention', async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <GapHeatmap classId="cls-1" heatmap={sampleHeatmap} />
      </MemoryRouter>
    )

    const tbody = screen.getAllByRole('rowgroup')[1]
    let rows = within(tbody).getAllByRole('row')
    expect(within(rows[0]).getByText('Alice Owusu')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Kwame Mensah')).toBeInTheDocument()
    expect(within(rows[2]).getByText('Zara Tetteh')).toBeInTheDocument()

    // Switch to "Needs attention" — Kwame (critical) first, Zara (no data) last
    await user.click(screen.getByRole('radio', { name: 'Needs attention' }))

    rows = within(tbody).getAllByRole('row')
    expect(within(rows[0]).getByText('Kwame Mensah')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Alice Owusu')).toBeInTheDocument()
    expect(within(rows[2]).getByText('Zara Tetteh')).toBeInTheDocument()
  })

  it('renders empty state when no students have joined', () => {
    render(
      <MemoryRouter>
        <GapHeatmap
          classId="cls-1"
          heatmap={{ topics: [], students: [], thresholds: { strong: 0.8, weak: 0.5 } }}
        />
      </MemoryRouter>
    )

    expect(screen.getByText(/No students have joined this class yet/i)).toBeInTheDocument()
  })

  it('renders error banner and invokes onRetry when clicked', async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()

    render(
      <MemoryRouter>
        <GapHeatmap classId="cls-1" heatmap={null} error="Network error" onRetry={onRetry} />
      </MemoryRouter>
    )

    expect(screen.getByText('Network error')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /try again/i }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('renders pending hatch, accessible level labels, cell navigation links, and focus column highlight', () => {
    const heatmapWithPending = {
      ...sampleHeatmap,
      students: [
        {
          id: 's1',
          full_name: 'Alice Owusu',
          answered_count: 3,
          overall_accuracy: 1.0,
          cells: {
            fractions: { attempts: 2, correct: 2, pending: 1, accuracy: 1.0, level: 'strong' },
            algebra: { attempts: 0, correct: 0, pending: 2, accuracy: null, level: 'none' },
          },
        },
      ],
    }

    render(
      <MemoryRouter>
        <GapHeatmap
          classId="cls-1"
          heatmap={heatmapWithPending}
          groupBy="topic"
          focusKey="fractions"
        />
      </MemoryRouter>
    )

    const fractionsCell = screen.getByRole('link', {
      name: /Alice Owusu, Fractions: 100 percent, Strong, 1 awaiting analysis/i,
    })
    expect(fractionsCell).toHaveAttribute('data-pending', 'true')
    expect(fractionsCell).toHaveAttribute(
      'href',
      '/class/cls-1/insights/students/s1?key=fractions'
    )

    const algebraCell = screen.getByRole('link', {
      name: /Alice Owusu, Algebra: No data, 2 awaiting analysis/i,
    })
    expect(algebraCell).toHaveAttribute('data-pending', 'true')

    // Focused column header has data-focused="true"
    const focusedHeader = screen.getByRole('columnheader', { name: 'Fractions' })
    expect(focusedHeader).toHaveAttribute('data-focused', 'true')
  })

  it('surfaces diagnostic threshold_concept in cell accessible label and tooltip', () => {
    const heatmapWithThreshold = {
      ...sampleHeatmap,
      group_by: 'concept',
      students: [
        {
          id: 's1',
          full_name: 'Alice Owusu',
          answered_count: 2,
          overall_accuracy: 0.5,
          cells: {
            algebra: {
              attempts: 2,
              correct: 1,
              pending: 0,
              accuracy: 0.5,
              level: 'weak',
              threshold_concept: 'Fractions',
            },
          },
        },
      ],
    }

    render(
      <MemoryRouter>
        <GapHeatmap classId="cls-1" heatmap={heatmapWithThreshold} groupBy="concept" />
      </MemoryRouter>
    )

    const cell = screen.getByRole('link', {
      name: /Alice Owusu, Algebra: 50 percent, Needs work, root gap Fractions/i,
    })
    expect(cell).toHaveTextContent(/Root gap: Fractions/i)
  })
})
