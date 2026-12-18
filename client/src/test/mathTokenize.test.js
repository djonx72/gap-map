import { describe, expect, it } from 'vitest'
import { containsMath, tokenizeMath } from '../lib/mathTokenize.js'

const math = text => tokenizeMath(text).filter(token => token.type === 'math')

describe('math tokenization', () => {
  it('keeps currency and escaped dollars as text', () => {
    expect(tokenizeMath('costs $5 and $10')).toEqual([{ type: 'text', value: 'costs $5 and $10' }])
    expect(tokenizeMath('Pay \\$5')).toEqual([{ type: 'text', value: 'Pay $5' }])
    expect(math('$x$2')).toHaveLength(0)
    expect(math('$ x $')).toHaveLength(0)
  })

  it('recognises inline and display delimiters with nested braces', () => {
    const tokens = math('$\\frac{a_{1}}{b}$ and $$x^2$$ and \\(y\\) and \\[z\\]')
    expect(tokens.map(t => [t.value, t.display])).toEqual([
      ['\\frac{a_{1}}{b}', false], ['x^2', true], ['y', false], ['z', true],
    ])
  })

  it('leaves unclosed and oversized inline expressions plain', () => {
    expect(containsMath('unfinished \\(x')).toBe(false)
    expect(containsMath('$' + 'x'.repeat(501) + '$')).toBe(false)
    expect(math('$' + 'x'.repeat(500) + '$')).toHaveLength(1)
    expect(math('$$' + 'x'.repeat(501) + '$$')).toHaveLength(1)
  })

  it('limits rendered segments to fifty', () => {
    const tokens = tokenizeMath(Array(52).fill('$x$').join(' '))
    expect(tokens.filter(t => t.type === 'math')).toHaveLength(50)
    expect(tokens.at(-1).value).toContain('$x$ $x$')
  })
})
