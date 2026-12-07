// backend/ai/gradeMcq.js
// Pure deterministic MCQ grading helper (no I/O or side effects).

/**
 * Normalises MCQ option/answer text for deterministic comparison:
 * Unicode NFC, trim, collapse internal whitespace to a single space, lowercase.
 *
 * @param {unknown} value
 * @returns {string}
 */
function normaliseMcqText(value) {
  if (typeof value !== 'string') return '';
  return value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Deterministically grades a multiple-choice submission by comparing the
 * student's answer text against the question's options and correct answer text.
 *
 * @param {Object} params
 * @param {string} params.studentAnswer
 * @param {string} params.correctAnswer
 * @param {Array<string>} params.options
 * @returns {'correct' | 'incorrect' | 'invalid' | 'ungradable'}
 */
function gradeMcq({ studentAnswer, correctAnswer, options }) {
  if (!Array.isArray(options) || options.length === 0) {
    return 'ungradable';
  }

  const normalisedCorrect = normaliseMcqText(correctAnswer);
  if (!normalisedCorrect) {
    return 'ungradable';
  }

  const normalisedOptions = options.map((opt) => normaliseMcqText(opt));

  // If the stored correctAnswer matches none of the options (legacy bad data),
  // mark ungradable so the caller can log a warning and fall through to AI.
  if (!normalisedOptions.includes(normalisedCorrect)) {
    return 'ungradable';
  }

  const normalisedStudent = normaliseMcqText(studentAnswer);
  if (!normalisedStudent || !normalisedOptions.includes(normalisedStudent)) {
    return 'invalid';
  }

  return normalisedStudent === normalisedCorrect ? 'correct' : 'incorrect';
}

export { gradeMcq, normaliseMcqText };
