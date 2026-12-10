// backend/ai/parseResponse.js
// Parses and validates Gemini's JSON response

import { cleanSuggestedConcept } from './conceptMapping.js';

const CONTROL_CHARS_RE = /[\x00-\x1F\x7F]/g;

function parseResponse(rawText) {
  // Remove markdown code fences if Gemini adds them
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned
      .replace(/^```(json)?\n?/, '')
      .replace(/\n?```$/, '')
      .trim();
  }

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(`Gemini response was not valid JSON: ${cleaned.slice(0, 200)}`);
  }

  // Validate all required fields are present
  const required = ['is_correct', 'root_gap', 'explanation', 'teacher_report', 'confidence_score'];
  for (const field of required) {
    if (!(field in parsed)) {
      throw new Error(`Missing required field in AI response: ${field}`);
    }
  }

  // Validate types
  if (typeof parsed.is_correct !== 'boolean') {
    throw new Error('is_correct must be a boolean');
  }

  if (typeof parsed.confidence_score !== 'number' ||
      parsed.confidence_score < 0 || parsed.confidence_score > 1) {
    throw new Error('confidence_score must be a number between 0 and 1');
  }

  // If correct, root_gap, next_step, concept_code, and suggested_concept must be null
  if (parsed.is_correct && parsed.root_gap !== null) {
    parsed.root_gap = null;
  }

  let nextStep = null;
  if (!parsed.is_correct && typeof parsed.next_step === 'string') {
    const trimmedNext = parsed.next_step.trim().slice(0, 400);
    nextStep = trimmedNext.length > 0 ? trimmedNext : null;
  }

  // Optional concept fields — missing fields must NOT fail parsing
  let conceptCode = null;
  if (!parsed.is_correct && typeof parsed.concept_code === 'string') {
    const cleanedCode = parsed.concept_code.replace(CONTROL_CHARS_RE, '').trim().slice(0, 20);
    conceptCode = cleanedCode.length > 0 ? cleanedCode : null;
  }

  const suggestedConcept = !parsed.is_correct
    ? cleanSuggestedConcept(parsed.suggested_concept)
    : null;

  return {
    is_correct:        parsed.is_correct,
    root_gap:          parsed.root_gap ?? null,
    explanation:       String(parsed.explanation).trim(),
    next_step:         nextStep,
    teacher_report:    String(parsed.teacher_report).trim(),
    confidence_score:  Number(parsed.confidence_score.toFixed(2)),
    concept_code:      conceptCode,
    suggested_concept: suggestedConcept,
  };
}

export { parseResponse };
