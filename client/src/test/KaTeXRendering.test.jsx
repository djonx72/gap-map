import { describe, expect, it } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import MathText from '../components/math/MathText.jsx'

describe('KaTeX rendering', () => {
  it('renders accessible MathML and falls back for malformed formulas', async () => {
    const { container } = render(<MathText>{'A $\\frac{1}{2}$ and $\\frac{a}$'}</MathText>)
    await waitFor(() => expect(container.querySelector('math')).toBeTruthy())
    expect(container.querySelector('code')).toHaveTextContent('$\\frac{a}$')
  })

  it('neutralises <script> and <img onerror> payloads in both plain text and math segments', async () => {
    const payload =
      'Text <script>window.__xss=1</script> <img src=x onerror="window.__xss=2"> ' +
      'and math $\\text{<script>window.__xss=3</script>}$ ' +
      'and $\\text{<img src=x onerror=alert(1)>}$ and $\\frac{1}{2}$'

    const { container } = render(<MathText>{payload}</MathText>)
    await waitFor(() => expect(container.querySelector('math')).toBeTruthy())

    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('[onerror]')).toBeNull()
    expect(window.__xss).toBeUndefined()
  })

  it('blocks \\href and \\url commands in math (trust: false) without creating clickable links', async () => {
    const payload =
      'Safe $x^2$ plus $\\href{javascript:alert(1)}{click}$ and $\\url{https://evil.example}$'

    const { container } = render(<MathText>{payload}</MathText>)
    await waitFor(() => expect(container.querySelector('math')).toBeTruthy())

    expect(container.querySelector('a')).toBeNull()
    expect(container.querySelector('[href]')).toBeNull()
    expect(container.textContent).toContain('\\href')
    expect(container.textContent).toContain('\\url')
  })

  it('never throws or blanks the page on severely malformed LaTeX', async () => {
    const payload =
      'Before $\\left(\\frac{1}{2}$ middle $\\undefinedcommand{x}$ after $\\frac{3}{4}$'

    const { container } = render(<MathText>{payload}</MathText>)
    await waitFor(() => expect(container.querySelector('math')).toBeTruthy())

    expect(container.textContent).toContain('Before')
    expect(container.textContent).toContain('middle')
    expect(container.textContent).toContain('after')
    expect(container.querySelectorAll('code').length).toBeGreaterThanOrEqual(2)
  })
})
