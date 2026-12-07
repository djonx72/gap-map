import { describe, it, expect } from 'vitest';
import { gradeMcq } from '../ai/gradeMcq.js';

describe('gradeMcq', () => {
  const options = ['x = 2', 'x = 4', 'x = 6', 'x = 8'];
  const correctAnswer = 'x = 4';

  it('returns "correct" for an exact match', () => {
    expect(gradeMcq({ studentAnswer: 'x = 4', correctAnswer, options })).toBe('correct');
  });

  it('normalises case, leading/trailing whitespace, and collapsed internal whitespace', () => {
    expect(gradeMcq({ studentAnswer: '  X  =   4 \t\n', correctAnswer, options })).toBe('correct');
    expect(
      gradeMcq({
        studentAnswer: 'x = 4',
        correctAnswer: '  X   = 4 ',
        options: ['x = 2', '  x  =   4 ', 'x = 6', 'x = 8'],
      })
    ).toBe('correct');
  });

  it('normalises Unicode NFC so composed and decomposed forms match', () => {
    const nfc = 'caf\u00e9'; // café (NFC)
    const nfd = 'cafe\u0301'; // cafe + combining acute (NFD)
    expect(
      gradeMcq({
        studentAnswer: nfd,
        correctAnswer: nfc,
        options: ['tea', nfc, 'juice', 'water'],
      })
    ).toBe('correct');
  });

  it('returns "incorrect" when the student picks a valid distractor option', () => {
    expect(gradeMcq({ studentAnswer: 'x = 6', correctAnswer, options })).toBe('incorrect');
    expect(gradeMcq({ studentAnswer: '  X =  8 ', correctAnswer, options })).toBe('incorrect');
  });

  it('returns "invalid" when the student answer matches none of the options', () => {
    expect(gradeMcq({ studentAnswer: 'x = 99', correctAnswer, options })).toBe('invalid');
    expect(gradeMcq({ studentAnswer: 'B', correctAnswer, options })).toBe('invalid');
  });

  it('returns "ungradable" when correctAnswer matches none of the options (legacy bad data)', () => {
    expect(gradeMcq({ studentAnswer: 'x = 4', correctAnswer: 'B', options })).toBe('ungradable');
    // Even if studentAnswer also doesn't match options, ungradable takes precedence over invalid
    expect(gradeMcq({ studentAnswer: 'B', correctAnswer: 'B', options })).toBe('ungradable');
  });

  it('returns "ungradable" when options is empty or not an array', () => {
    expect(gradeMcq({ studentAnswer: 'x = 4', correctAnswer, options: [] })).toBe('ungradable');
    expect(gradeMcq({ studentAnswer: 'x = 4', correctAnswer, options: null })).toBe('ungradable');
  });
});
