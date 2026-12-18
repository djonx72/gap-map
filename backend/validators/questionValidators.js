import { isValidUUID } from './classValidators.js';

export const VALID_TYPES = ['mcq', 'short', 'long', 'math'];
export const VALID_DIFFICULTIES = ['easy', 'medium', 'hard'];

export const validateCreateQuestionInput = (body) => {
  if (!body) return { isValid: false, error: 'Request body is required.' };

  let { class_id, topic, type, difficulty, content, correct_answer, options, explanation, concept_id } = body;

  const requiredFields = ['class_id', 'topic', 'type', 'difficulty', 'content', 'correct_answer'];
  for (const field of requiredFields) {
    if (!body[field] || typeof body[field] !== 'string' || body[field].trim() === '') {
      return { isValid: false, error: `Missing or empty field: ${field}` };
    }
  }

  class_id = class_id.trim();
  if (!isValidUUID(class_id)) {
    return { isValid: false, error: 'Invalid class ID.' };
  }

  topic = topic.trim();
  type = type.trim();
  difficulty = difficulty.trim();
  content = content.trim();
  correct_answer = correct_answer.trim();

  if (!VALID_TYPES.includes(type)) {
    return { isValid: false, error: `Invalid type. Must be one of: ${VALID_TYPES.join(', ')}` };
  }

  if (!VALID_DIFFICULTIES.includes(difficulty)) {
    return { isValid: false, error: `Invalid difficulty. Must be one of: ${VALID_DIFFICULTIES.join(', ')}` };
  }

  if (topic.length > 150) return { isValid: false, error: 'Topic cannot exceed 150 characters.' };
  if (content.length > 5000) return { isValid: false, error: 'Content cannot exceed 5000 characters.' };
  if (correct_answer.length > 5000) return { isValid: false, error: 'Correct answer cannot exceed 5000 characters.' };

  let trimmedOptions = null;
  if (type === 'mcq') {
    if (!options || !Array.isArray(options) || options.length !== 4) {
      return { isValid: false, error: 'MCQ questions require exactly 4 options in an array.' };
    }
    
    trimmedOptions = options.map(o => typeof o === 'string' ? o.trim() : '');
    if (trimmedOptions.some(o => o === '')) {
      return { isValid: false, error: 'All 4 options must be non-empty strings.' };
    }
    if (trimmedOptions.some(o => o.length > 300)) {
      return { isValid: false, error: 'Each option cannot exceed 300 characters.' };
    }

    if (!trimmedOptions.includes(correct_answer)) {
      return { isValid: false, error: 'The correct answer must match one of the four options exactly.' };
    }
  }

  let trimmedExplanation = null;
  if (explanation !== undefined && explanation !== null) {
    if (typeof explanation !== 'string') {
      return { isValid: false, error: 'Explanation must be a string.' };
    }
    const cleanExp = explanation.trim();
    if (cleanExp.length > 2000) {
      return { isValid: false, error: 'Explanation cannot exceed 2000 characters.' };
    }
    trimmedExplanation = cleanExp.length > 0 ? cleanExp : null;
  }

  let normalizedConceptId = null;
  if (concept_id !== undefined && concept_id !== null && concept_id !== '') {
    if (typeof concept_id !== 'string' || !isValidUUID(concept_id.trim())) {
      return { isValid: false, error: 'Invalid concept ID.' };
    }
    normalizedConceptId = concept_id.trim();
  }

  return {
    isValid: true,
    data: {
      class_id,
      topic,
      type,
      difficulty,
      content,
      correct_answer,
      options: trimmedOptions,
      explanation: trimmedExplanation,
      concept_id: normalizedConceptId,
    }
  };
};

export const validateClassIdParam = (id) => isValidUUID(id);

export const QUESTION_EDITABLE_FIELDS = [
  'topic',
  'content',
  'difficulty',
  'explanation',
  'correct_answer',
  'options',
  'type',
  'concept_id',
];

export const QUESTION_LOCKED_WHEN_USED_FIELDS = [
  'correct_answer',
  'options',
  'type',
  'concept_id',
];

/**
 * Extracts allowed patch keys for PATCH /questions/:id and ensures at least one
 * recognised field is present. Full field/cross-field validation runs after merging
 * with the existing question via `validateCreateQuestionInput`.
 */
export const validateUpdateQuestionPatch = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { isValid: false, error: 'Request body is required.' };
  }

  const patch = {};
  let fieldCount = 0;
  for (const key of QUESTION_EDITABLE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(body, key)) {
      patch[key] = body[key];
      fieldCount += 1;
    }
  }

  if (fieldCount === 0) {
    return { isValid: false, error: 'Provide at least one field to update.' };
  }

  return { isValid: true, data: patch };
};
