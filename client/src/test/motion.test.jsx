import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import fs from 'node:fs'
import path from 'node:path'
import {
  Reveal,
  CountUp,
  GapLine,
  ScoreRing,
  ProgressBar,
  Spotlight,
  AnimatedTabs,
} from '../components/motion/index.js'
import SegmentedControl from '../components/common/SegmentedControl.jsx'

function mockReducedMotion(matches) {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: query === '(prefers-reduced-motion: reduce)' ? matches : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))
}

describe('Motion primitives', () => {
  const originalMatchMedia = window.matchMedia

  beforeEach(() => {
    document.documentElement.removeAttribute('data-reduced-motion')
    document.documentElement.classList.remove('motion-ok')
    mockReducedMotion(false)
  })

  afterEach(() => {
    window.matchMedia = originalMatchMedia
    vi.restoreAllMocks()
  })

  it('Reveal adds .reveal class, --i stagger variable, and marks html.motion-ok', () => {
    render(
      <Reveal index={3} data-testid="reveal-box">
        <span>Hello</span>
      </Reveal>
    )
    const el = screen.getByTestId('reveal-box')
    expect(el).toHaveClass('reveal')
    expect(el.style.getPropertyValue('--i')).toBe('3')
    expect(document.documentElement.classList.contains('motion-ok')).toBe(true)
  })

  it('CountUp renders final formatted value immediately in DOM with aria-label and tabular-nums', () => {
    mockReducedMotion(true)
    render(<CountUp value={1250} suffix=" pts" locale="en-US" />)
    const el = screen.getByLabelText('1,250 pts')
    expect(el).toHaveTextContent('1,250 pts')
    expect(el).toHaveClass('tabular-nums')
  })

  it('CountUp updates immediately to a new value under reduced motion', () => {
    mockReducedMotion(true)
    const { rerender } = render(<CountUp value={40} suffix="%" />)
    expect(screen.getByLabelText('40%')).toHaveTextContent('40%')

    rerender(<CountUp value={92} suffix="%" />)
    expect(screen.getByLabelText('92%')).toHaveTextContent('92%')
  })

  it('GapLine uses pathLength=1, supports controlled progress, and draws instantly under reduced motion', () => {
    const { container, rerender } = render(<GapLine progress={0.25} ariaLabel="Loading line" />)
    const pathEl = container.querySelector('path')
    expect(pathEl).toHaveAttribute('pathLength', '1')
    expect(Number(pathEl.style.strokeDashoffset)).toBeCloseTo(0.75, 5)

    rerender(<GapLine progress={1} ariaLabel="Loading line" />)
    expect(Number(pathEl.style.strokeDashoffset)).toBeCloseTo(0, 5)

    mockReducedMotion(true)
    const { container: reducedContainer } = render(<GapLine variant="signature" />)
    const reducedPath = reducedContainer.querySelector('path')
    expect(reducedPath.style.strokeDashoffset).toBe('0')
    expect(reducedPath.style.transition).toBe('none')
  })

  it('ScoreRing renders accessible score label and CountUp in the centre', () => {
    mockReducedMotion(true)
    render(<ScoreRing value={78} label="Mastery" color="sage" />)
    expect(screen.getByRole('img', { name: 'Mastery: 78%' })).toBeInTheDocument()
    expect(screen.getByLabelText('78%')).toHaveTextContent('78%')
  })

  it('ProgressBar uses transform scaleX and exposes progressbar ARIA attributes', () => {
    render(<ProgressBar value={45} max={100} label="Quiz progress" />)
    const bar = screen.getByRole('progressbar', { name: 'Quiz progress' })
    expect(bar).toHaveAttribute('aria-valuenow', '45')
    expect(bar).toHaveAttribute('aria-valuemax', '100')
    expect(bar.firstElementChild.style.transform).toBe('scaleX(0.45)')
  })

  it('Spotlight updates --spot-x and --spot-y on hover-capable fine pointer devices', () => {
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query === '(hover: hover) and (pointer: fine)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0)
      return 1
    })

    render(
      <Spotlight data-testid="spot-card">
        <p>Card content</p>
      </Spotlight>
    )
    const card = screen.getByTestId('spot-card')
    card.getBoundingClientRect = () => ({ left: 10, top: 20, width: 200, height: 100 })
    fireEvent.pointerMove(card, { clientX: 60, clientY: 70 })

    expect(card.style.getPropertyValue('--spot-x')).toBe('50px')
    expect(card.style.getPropertyValue('--spot-y')).toBe('50px')
  })

  it('AnimatedTabs supports tablist ARIA, roving tabindex, and arrow/Home/End keyboard navigation', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const options = [
      { id: 'one', label: 'First', panelId: 'p1' },
      { id: 'two', label: 'Second', panelId: 'p2' },
      { id: 'three', label: 'Third', panelId: 'p3' },
    ]

    const { rerender } = render(
      <AnimatedTabs
        mode="tabs"
        options={options}
        value="one"
        onChange={onChange}
        ariaLabel="Sections"
      />
    )

    expect(screen.getByRole('tablist', { name: 'Sections' })).toBeInTheDocument()
    const tabs = screen.getAllByRole('tab')
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(tabs[0]).toHaveAttribute('tabindex', '0')
    expect(tabs[1]).toHaveAttribute('tabindex', '-1')
    expect(tabs[2]).toHaveAttribute('tabindex', '-1')

    tabs[0].focus()
    await user.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenCalledWith('two')
    expect(document.activeElement).toBe(tabs[1])

    rerender(
      <AnimatedTabs
        mode="tabs"
        options={options}
        value="two"
        onChange={onChange}
        ariaLabel="Sections"
      />
    )
    await user.keyboard('{End}')
    expect(onChange).toHaveBeenCalledWith('three')
    expect(document.activeElement).toBe(tabs[2])

    await user.keyboard('{Home}')
    expect(onChange).toHaveBeenCalledWith('one')
    expect(document.activeElement).toBe(tabs[0])

    await user.keyboard('{ArrowLeft}')
    expect(onChange).toHaveBeenCalledWith('three')
    expect(document.activeElement).toBe(tabs[2])
  })

  it('SegmentedControl exposes radiogroup/radio ARIA and keyboard navigation', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <SegmentedControl
        options={[
          { id: 'a', label: 'Alpha' },
          { id: 'b', label: 'Beta' },
        ]}
        value="a"
        onChange={onChange}
        ariaLabel="Mode"
      />
    )

    expect(screen.getByRole('radiogroup', { name: 'Mode' })).toBeInTheDocument()
    const radios = screen.getAllByRole('radio')
    expect(radios[0]).toHaveAttribute('aria-checked', 'true')
    radios[0].focus()
    await user.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenCalledWith('b')
  })
})

describe('styles/motion.css safety invariants', () => {
  it('ensures every content opacity:0 initial state sits inside @supports or under html.motion-ok', () => {
    const cssPath = path.resolve(process.cwd(), 'src/styles/motion.css')
    const rawCss = fs.readFileSync(cssPath, 'utf8')
    // Strip block comments
    const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '')

    // Walk top-level and nested blocks to inspect every declaration of `opacity: 0`
    const stack = []
    let buffer = ''
    const violations = []

    for (let i = 0; i < css.length; i++) {
      const ch = css[i]
      if (ch === '{') {
        const header = buffer.trim()
        stack.push(header)
        buffer = ''
      } else if (ch === '}') {
        const body = buffer.trim()
        const currentHeader = stack[stack.length - 1] || ''
        if (/\bopacity\s*:\s*0(?:\s*;|\s*!important|\s*$)/.test(body)) {
          const ancestors = stack.slice(0, -1)
          const inKeyframes = ancestors.some((h) => h.startsWith('@keyframes'))
          const inStartingStyle = ancestors.some((h) => h.startsWith('@starting-style'))
          const inSupports = ancestors.some((h) => h.startsWith('@supports'))
          const inReducedMotion = ancestors.some((h) => h.includes('prefers-reduced-motion: reduce'))
          const underMotionOk = currentHeader.includes('html.motion-ok')
          const isClosedNativeOverlay =
            /^(dialog\.gm-dialog(?:::backdrop)?|\[popover\]\.gm-popover)$/.test(currentHeader)
          const isPseudoHighlight = currentHeader.includes('::before') || currentHeader.includes('::after')
          const isExitingState = currentHeader.includes('[data-state="exiting"]')

          const allowed =
            inKeyframes ||
            inStartingStyle ||
            inSupports ||
            underMotionOk ||
            inReducedMotion ||
            isClosedNativeOverlay ||
            isPseudoHighlight ||
            isExitingState

          if (!allowed) {
            violations.push({ selector: currentHeader, ancestors })
          }
        }
        stack.pop()
        buffer = ''
      } else {
        buffer += ch
      }
    }

    expect(violations).toEqual([])
  })
})
