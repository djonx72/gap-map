import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Profiler } from 'react'
import InsightsSummaryStrip from '../components/insights/InsightsSummaryStrip.jsx'
import GapHeatmap from '../components/insights/GapHeatmap.jsx'
import AnswerReviewCard from '../components/insights/AnswerReviewCard.jsx'
import CommonGapsList from '../components/insights/CommonGapsList.jsx'

const SAMPLE_HEATMAP = {
  group_by: 'topic',
  thresholds: { strong: 0.8, weak: 0.5 },
  topics: [
    { key: 'fractions', label: 'Fractions' },
    { key: 'algebra', label: 'Algebra' },
  ],
  students: [
    {
      id: 's1',
      full_name: 'Ama Boateng',
      answered_count: 4,
      overall_accuracy: 0.85,
      cells: {
        fractions: { attempts: 2, correct: 2, pending: 0, accuracy: 1, level: 'strong' },
        algebra: { attempts: 2, correct: 1, pending: 1, accuracy: 0.5, level: 'weak' },
      },
    },
    {
      id: 's2',
      full_name: 'Kofi Mensah',
      answered_count: 4,
      overall_accuracy: 0.25,
      cells: {
        fractions: { attempts: 2, correct: 0, pending: 0, accuracy: 0, level: 'critical' },
        algebra: { attempts: 2, correct: 1, pending: 0, accuracy: 0.5, level: 'weak' },
      },
    },
  ],
}

describe('Insights interaction polish', () => {
  const originalMatchMedia = window.matchMedia

  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    window.matchMedia = originalMatchMedia
  })

  it('InsightsSummaryStrip renders exact final numbers immediately under reduced motion and updates on filter change', () => {
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    const { rerender } = render(
      <InsightsSummaryStrip
        overview={{
          student_count: 24,
          question_count: 10,
          completed_students: 18,
          class_accuracy: 0.72,
          students_needing_attention: 5,
        }}
      />
    )

    expect(screen.getByLabelText('24')).toHaveTextContent('24')
    expect(screen.getByLabelText('10')).toHaveTextContent('10')
    expect(screen.getByLabelText('18 of 24')).toHaveTextContent('18 of 24')
    expect(screen.getByLabelText('72%')).toHaveTextContent('72%')

    // Filter changes -> updates immediately to new final values
    rerender(
      <InsightsSummaryStrip
        overview={{
          student_count: 24,
          question_count: 5,
          completed_students: 20,
          class_accuracy: 0.88,
          students_needing_attention: 2,
        }}
      />
    )

    expect(screen.getByLabelText('5')).toHaveTextContent('5')
    expect(screen.getByLabelText('20 of 24')).toHaveTextContent('20 of 24')
    expect(screen.getByLabelText('88%')).toHaveTextContent('88%')
  })

  it('GapHeatmap crosshair hover and legend dimming mutate DOM attributes without causing React re-renders', () => {
    let renderCount = 0
    const onRender = () => {
      renderCount += 1
    }

    const { container } = render(
      <MemoryRouter>
        <Profiler id="heatmap" onRender={onRender}>
          <GapHeatmap classId="cls-1" heatmap={SAMPLE_HEATMAP} />
        </Profiler>
      </MemoryRouter>
    )

    const initialRenders = renderCount
    const table = container.querySelector('table.gm-hm-table')
    expect(table).not.toBeNull()

    // Hover cells across different columns
    const col0Cell = container.querySelector('td[data-col="0"]')
    const col1Cell = container.querySelector('td[data-col="1"]')
    fireEvent.mouseEnter(col0Cell)
    expect(table.dataset.hoverCol).toBe('0')

    fireEvent.mouseEnter(col1Cell)
    expect(table.dataset.hoverCol).toBe('1')

    fireEvent.mouseLeave(table)
    expect(table.dataset.hoverCol).toBeUndefined()

    // Hover legend item to dim non-matching cells
    const strongLegend = container.querySelector('[data-legend-item="strong"]')
    fireEvent.mouseEnter(strongLegend)
    expect(table.dataset.legendLevel).toBe('strong')

    fireEvent.mouseLeave(strongLegend.parentElement)
    expect(table.dataset.legendLevel).toBeUndefined()

    // Zero React re-renders triggered by crosshair or legend hover
    expect(renderCount).toBe(initialRenders)
  })

  it('GapHeatmap keeps focus on the sort control when reordering rows', () => {
    render(
      <MemoryRouter>
        <GapHeatmap classId="cls-1" heatmap={SAMPLE_HEATMAP} />
      </MemoryRouter>
    )

    const attentionRadio = screen.getByRole('radio', { name: 'Needs attention' })
    attentionRadio.focus()
    fireEvent.click(attentionRadio)

    expect(attentionRadio).toHaveAttribute('aria-checked', 'true')
    expect(document.activeElement).toBe(attentionRadio)
  })

  it('CommonGapsList uses scaleX bars and AnswerReviewCard expands with grid-rows', () => {
    const { container } = render(
      <div>
        <CommonGapsList gaps={[{ root_gap: 'Equivalent fractions', count: 4 }]} />
        <AnswerReviewCard
          answer={{
            topic: 'Fractions',
            type: 'short',
            question_text: 'What is 1/2 + 1/3?',
            student_answer: '2/5',
            correct_answer: '5/6',
            analysed: true,
            is_correct: false,
            root_gap: 'Equivalent fractions',
            explanation: 'Find a common denominator.',
            teacher_report: 'Needs review.',
          }}
        />
      </div>
    )

    // CommonGapsList bar uses transform scaleX, not width%
    const barFill = container.querySelector('.bg-amber.origin-left')
    expect(barFill).not.toBeNull()
    expect(barFill.style.transform).toContain('scaleX')

    // AnswerReviewCard expands cleanly
    const toggleBtn = screen.getByRole('button', { name: /What is 1\/2 \+ 1\/3\?/i })
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggleBtn)
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true')
  })
})
