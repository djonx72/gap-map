// backend/ai/questionGeneration/generateQuestionDrafts.js
// Orchestrates AI question draft generation, strict validation, and batched self-check.

import crypto from 'node:crypto';
import { validateCreateQuestionInput } from '../../validators/questionValidators.js';
import { verifyDrafts } from './verifyDrafts.js';

function validateDistractorNotes(rawNotes) {
  if (Array.isArray(rawNotes)) {
    const cleaned = rawNotes
      .map((n) => (typeof n === 'string' ? n.trim() : ''))
      .filter((n) => n.length > 0);
    return cleaned.length === 3 ? cleaned : null;
  }
  if (rawNotes && typeof rawNotes === 'object') {
    const entries = Object.values(rawNotes)
      .map((n) => (typeof n === 'string' ? n.trim() : ''))
      .filter((n) => n.length > 0);
    return entries.length >= 3 ? entries.slice(0, 3) : null;
  }
  return null;
}

function validateMcqDistractors(options, correctAnswer) {
  const normKey = correctAnswer.trim().toLowerCase();
  const seen = new Set();
  let keyMatches = 0;

  for (const opt of options) {
    const norm = opt.trim().toLowerCase();
    if (!norm) return false;
    if (seen.has(norm)) return false;
    seen.add(norm);
    if (norm === normKey) keyMatches++;
  }

  return seen.size === 4 && keyMatches === 1;
}

/**
 * Parses and validates raw draft objects returned by the provider.
 * Server assigns `class_id`, `topic`, and `concept_id` (never trusts the model).
 */
export function validateRawDrafts(rawDrafts, { classId, conceptId, conceptName, allowedTypes, mode = 'teacher' }) {
  const list = Array.isArray(rawDrafts) ? rawDrafts : [];
  const defaultTypes = mode === 'pool' ? ['mcq', 'short'] : ['mcq', 'short', 'long', 'math'];
  const allowed = new Set(Array.isArray(allowedTypes) ? allowedTypes : defaultTypes);
  const validationClassId = classId || '00000000-0000-0000-0000-000000000000';

  const valid = [];
  let dropped = 0;

  for (const raw of list) {
    if (!raw || typeof raw !== 'object') {
      dropped++;
      continue;
    }

    const type = typeof raw.type === 'string' ? raw.type.trim() : '';
    if (!allowed.has(type)) {
      dropped++;
      continue;
    }

    const candidate = {
      class_id: validationClassId,
      topic: conceptName,
      type,
      difficulty: raw.difficulty,
      content: raw.content,
      correct_answer: raw.correct_answer,
      options: type === 'mcq' ? raw.options : null,
      explanation: raw.explanation ?? null,
      concept_id: conceptId,
    };

    const result = validateCreateQuestionInput(candidate);
    if (!result.isValid) {
      dropped++;
      continue;
    }

    let distractorNotes = null;
    if (type === 'mcq') {
      if (!validateMcqDistractors(result.data.options, result.data.correct_answer)) {
        dropped++;
        continue;
      }
      distractorNotes = validateDistractorNotes(raw.distractor_notes);
      if (!distractorNotes) {
        dropped++;
        continue;
      }
    }

    let acceptedAnswers = null;
    if (mode === 'pool') {
      if (type !== 'mcq' && type !== 'short') {
        dropped++;
        continue;
      }
      if (result.data.difficulty !== 'easy' && result.data.difficulty !== 'medium') {
        dropped++;
        continue;
      }
      if (type === 'mcq') {
        acceptedAnswers = [result.data.correct_answer];
      } else {
        const rawAcc = Array.isArray(raw.accepted_answers)
          ? raw.accepted_answers
              .map((a) => (typeof a === 'string' ? a.trim() : ''))
              .filter(Boolean)
          : [];
        if (rawAcc.length === 0) {
          dropped++;
          continue;
        }
        acceptedAnswers = [...new Set([result.data.correct_answer, ...rawAcc])];
      }
    }

    const hint =
      typeof raw.hint === 'string' && raw.hint.trim()
        ? raw.hint.trim().slice(0, 300)
        : null;
    const rationale = typeof raw.rationale === 'string' ? raw.rationale.trim().slice(0, 300) : '';
    if (mode === 'teacher' && !rationale) {
      dropped++;
      continue;
    }

    valid.push({
      draft_id: crypto.randomUUID(),
      type: result.data.type,
      difficulty: result.data.difficulty,
      content: result.data.content,
      options: result.data.options,
      correct_answer: result.data.correct_answer,
      accepted_answers: acceptedAnswers,
      explanation: result.data.explanation,
      rationale,
      hint,
      distractor_notes: distractorNotes,
      concept_id: conceptId,
    });
  }

  return { valid, dropped };
}

/**
 * Generates, validates, and independently checks question drafts.
 * NEVER persists anything to the database.
 */
export async function generateQuestionDrafts(provider, params, opts = {}) {
  const {
    classId = null,
    schoolId = null,
    subject,
    concept,
    difficulty,
    count,
    types,
    notes,
    avoid,
    mode = 'teacher',
    feature = 'question_generation',
  } = params;

  const rawDrafts = await provider.generateQuestions(
    {
      subject,
      concept,
      difficulty,
      count,
      types,
      notes,
      avoid,
      mode,
    },
    {
      priority: 'interactive',
      feature,
      classId,
      schoolId,
    }
  );

  const { valid, dropped } = validateRawDrafts(rawDrafts, {
    classId,
    conceptId: concept.id,
    conceptName: concept.name,
    allowedTypes: types,
    mode,
  });

  if (valid.length === 0) {
    return {
      drafts: [],
      dropped,
      expected_count: count,
      complete: false,
      ai_available: true,
    };
  }

  const { drafts: checked, ai_available } = await verifyDrafts(provider, valid, {
    classId,
    schoolId,
  });

  return {
    drafts: checked.map((d) => ({
      draft_id: d.draft_id,
      type: d.type,
      difficulty: d.difficulty,
      content: d.content,
      options: d.options,
      correct_answer: d.correct_answer,
      ...(mode === 'pool' ? { accepted_answers: d.accepted_answers, hint: d.hint } : {}),
      explanation: d.explanation,
      rationale: d.rationale,
      concept_id: d.concept_id,
      tested_concept_id: d.concept_id,
      check: d.check,
    })),
    dropped,
    expected_count: count,
    complete: checked.length === count,
    ai_available,
  };
}
