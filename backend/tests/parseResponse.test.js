import { describe, it, expect } from 'vitest';
import { parseResponse } from '../ai/parseResponse.js';

const validPayload = {
  is_correct: false,
  root_gap: 'Inverse operations in linear equations',
  explanation: '  Great try! Remember to subtract 3 from both sides before dividing.  ',
  teacher_report: '  Student added 3 instead of subtracting 3 when isolating x. Review inverse operations.  ',
  confidence_score: 0.916,
};

describe('parseResponse', () => {
  it('parses a valid, well-formed JSON response into the expected shape', () => {
    const result = parseResponse(JSON.stringify(validPayload));

    expect(result).toEqual({
      is_correct: false,
      root_gap: 'Inverse operations in linear equations',
      explanation: 'Great try! Remember to subtract 3 from both sides before dividing.',
      next_step: null,
      teacher_report: 'Student added 3 instead of subtracting 3 when isolating x. Review inverse operations.',
      confidence_score: 0.92,
      concept_code: null,
      suggested_concept: null,
    });
  });

  it('parses a response wrapped in ```json ... ``` markdown code fences', () => {
    const fenced = `\`\`\`json\n${JSON.stringify(validPayload)}\n\`\`\``;
    const result = parseResponse(fenced);

    expect(result).toEqual({
      is_correct: false,
      root_gap: 'Inverse operations in linear equations',
      explanation: 'Great try! Remember to subtract 3 from both sides before dividing.',
      next_step: null,
      teacher_report: 'Student added 3 instead of subtracting 3 when isolating x. Review inverse operations.',
      confidence_score: 0.92,
      concept_code: null,
      suggested_concept: null,
    });
  });

  it('parses a response wrapped in plain ``` ... ``` markdown code fences', () => {
    const fenced = `\`\`\`\n${JSON.stringify(validPayload)}\n\`\`\``;
    const result = parseResponse(fenced);

    expect(result.is_correct).toBe(false);
    expect(result.root_gap).toBe('Inverse operations in linear equations');
  });

  it('throws when the response is not valid JSON', () => {
    expect(() => parseResponse('not valid json at all')).toThrow(
      'Gemini response was not valid JSON'
    );
  });

  it.each([
    'is_correct',
    'root_gap',
    'explanation',
    'teacher_report',
    'confidence_score',
  ])('throws when required field "%s" is missing', (missingField) => {
    const incomplete = { ...validPayload };
    delete incomplete[missingField];

    expect(() => parseResponse(JSON.stringify(incomplete))).toThrow(
      `Missing required field in AI response: ${missingField}`
    );
  });

  it('throws when is_correct is not a boolean', () => {
    const invalid = { ...validPayload, is_correct: 'false' };

    expect(() => parseResponse(JSON.stringify(invalid))).toThrow(
      'is_correct must be a boolean'
    );
  });

  it.each([-0.01, 1.01, -1, 2, '0.85', null])(
    'throws when confidence_score is invalid or outside 0.00-1.00 (%s)',
    (badScore) => {
      const invalid = { ...validPayload, confidence_score: badScore };

      expect(() => parseResponse(JSON.stringify(invalid))).toThrow(
        'confidence_score must be a number between 0 and 1'
      );
    }
  );

  it('accepts boundary confidence_score values 0 and 1', () => {
    const atZero = parseResponse(JSON.stringify({ ...validPayload, confidence_score: 0 }));
    const atOne = parseResponse(JSON.stringify({ ...validPayload, confidence_score: 1 }));

    expect(atZero.confidence_score).toBe(0);
    expect(atOne.confidence_score).toBe(1);
  });

  it('forces root_gap to null when is_correct is true regardless of raw value', () => {
    const correctWithGap = {
      ...validPayload,
      is_correct: true,
      root_gap: 'Some spurious gap from the model',
    };

    const result = parseResponse(JSON.stringify(correctWithGap));

    expect(result.is_correct).toBe(true);
    expect(result.root_gap).toBeNull();
    expect(result.next_step).toBeNull();
  });

  it('preserves trimmed next_step when incorrect and clears it when correct', () => {
    const wrongWithNext = parseResponse(
      JSON.stringify({
        ...validPayload,
        next_step: '  Practice subtracting constants from both sides first.  ',
      })
    );
    expect(wrongWithNext.next_step).toBe('Practice subtracting constants from both sides first.');

    const rightWithNext = parseResponse(
      JSON.stringify({
        ...validPayload,
        is_correct: true,
        next_step: 'Should be cleared',
      })
    );
    expect(rightWithNext.next_step).toBeNull();
  });

  it('parses concept_code and cleans suggested_concept (trimmed, control chars stripped, max 80 chars)', () => {
    const withCode = parseResponse(
      JSON.stringify({
        ...validPayload,
        concept_code: '  C12 ',
        suggested_concept: null,
      })
    );
    expect(withCode.concept_code).toBe('C12');
    expect(withCode.suggested_concept).toBeNull();

    const longSuggestion = `  \x00\x07Solving\nquadratic\t${'x'.repeat(100)}  `;
    const withSuggested = parseResponse(
      JSON.stringify({
        ...validPayload,
        concept_code: null,
        suggested_concept: longSuggestion,
      })
    );
    expect(withSuggested.concept_code).toBeNull();
    expect(withSuggested.suggested_concept.length).toBeLessThanOrEqual(80);
    expect(withSuggested.suggested_concept).not.toMatch(/[\x00-\x1F\x7F]/);
    expect(withSuggested.suggested_concept.startsWith('Solving quadratic')).toBe(true);
  });

  it('clears concept_code and suggested_concept when is_correct is true', () => {
    const result = parseResponse(
      JSON.stringify({
        ...validPayload,
        is_correct: true,
        concept_code: 'C5',
        suggested_concept: 'Should not appear',
      })
    );
    expect(result.concept_code).toBeNull();
    expect(result.suggested_concept).toBeNull();
  });
});
