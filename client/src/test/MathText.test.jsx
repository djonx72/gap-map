import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import MathText from '../components/math/MathText.jsx'

const load = vi.hoisted(() => vi.fn())
vi.mock('../lib/katexBundle.js', () => {
  load()
  return { default: { renderToString: value => {
    if (value === '\\bad') throw new Error('Invalid expression')
    return '<span>Rendered formula</span>'
  } } }
})

describe('MathText', () => {
  it('loads only for math, shows source while loading and falls back on errors', async () => {
    const { rerender } = render(<MathText>Ordinary text</MathText>)
    expect(screen.getByText('Ordinary text')).toBeInTheDocument()
    expect(load).not.toHaveBeenCalled()
    rerender(<MathText>{'Value $x$'}</MathText>)
    expect(screen.getByText('Value $x$')).toBeInTheDocument()
    await screen.findByText('Rendered formula')
    expect(load).toHaveBeenCalledTimes(1)
    rerender(<MathText>{'$\\bad$'}</MathText>)
    await waitFor(() => expect(screen.getByText('$\\bad$').tagName).toBe('CODE'))
  })
})
