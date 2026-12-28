import { describe, it, expect } from 'vitest';
import { normaliseAnswer, answersMatch, parseRational } from '../lib/answerNormalise.js';

describe('answerNormalise', () => {
  it('equates decimals, fractions, reduced fractions, and LaTeX fractions', () => {
    expect(answersMatch('0.5', '1/2')).toBe(true);
    expect(answersMatch('0.50', '\\frac{1}{2}')).toBe(true);
    expect(answersMatch('$\\dfrac{2}{4}$', '1/2')).toBe(true);
    expect(answersMatch('\\tfrac{3}{6}', '0.5')).toBe(true);
    expect(answersMatch('1 1/2', '1.5')).toBe(true);
    expect(answersMatch('-2/4', '-0.5')).toBe(true);
  });

  it('rejects non-matching rationals and malformed values', () => {
    expect(answersMatch('1/3', '0.33')).toBe(false);
    expect(answersMatch('2/5', '3/5')).toBe(false);
    expect(parseRational('1/0')).toBeNull();
    expect(answersMatch('', '1')).toBe(false);
  });

  it('normalises non-rational text consistently', () => {
    expect(normaliseAnswer('  $x = 4$ ')).toBe('x=4');
    expect(answersMatch('Photosynthesis', 'photosynthesis')).toBe(true);
    expect(answersMatch('x = 7', '$x=7$')).toBe(true);
  });
});
