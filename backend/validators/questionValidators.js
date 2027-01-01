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

export const VALID_CHECK_STATUSES = ['verified', 'mismatch', 'unverifiable'];

export const validateGenerateQuestionsInput = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { isValid: false, error: 'Request body is required.' };
  }

  const { class_id, concept_id, difficulty, count, types, notes, avoid } = body;

  if (!class_id || typeof class_id !== 'string' || !isValidUUID(class_id.trim())) {
    return { isValid: false, error: 'Valid class_id is required.' };
  }
  if (!concept_id || typeof concept_id !== 'string' || !isValidUUID(concept_id.trim())) {
    return { isValid: false, error: 'Valid concept_id is required.' };
  }

  const cleanDifficulty = typeof difficulty === 'string' ? difficulty.trim() : '';
  if (!VALID_DIFFICULTIES.includes(cleanDifficulty)) {
    return { isValid: false, error: `Invalid difficulty. Must be one of: ${VALID_DIFFICULTIES.join(', ')}` };
  }

  const parsedCount = Number(count);
  if (!Number.isInteger(parsedCount) || parsedCount < 1 || parsedCount > 10) {
    return { isValid: false, error: 'count must be an integer between 1 and 10.' };
  }

  if (!Array.isArray(types) || types.length === 0) {
    return { isValid: false, error: 'types must be a non-empty array of valid question types.' };
  }
  const cleanTypes = [...new Set(types.map((t) => (typeof t === 'string' ? t.trim() : '')))];
  if (cleanTypes.some((t) => !VALID_TYPES.includes(t))) {
    return { isValid: false, error: `Invalid type in types. Allowed: ${VALID_TYPES.join(', ')}` };
  }

  let cleanNotes = '';
  if (notes !== undefined && notes !== null) {
    if (typeof notes !== 'string') {
      return { isValid: false, error: 'notes must be a string.' };
    }
    cleanNotes = notes.trim().slice(0, 1000);
  }

  let cleanAvoid = [];
  if (avoid !== undefined && avoid !== null) {
    if (!Array.isArray(avoid)) {
      return { isValid: false, error: 'avoid must be an array of strings.' };
    }
    cleanAvoid = avoid
      .filter((s) => typeof s === 'string' && s.trim().length > 0)
      .slice(0, 15)
      .map((s) => s.trim().slice(0, 300));
  }

  return {
    isValid: true,
    data: {
      class_id: class_id.trim(),
      concept_id: concept_id.trim(),
      difficulty: cleanDifficulty,
      count: parsedCount,
      types: cleanTypes,
      notes: cleanNotes,
      avoid: cleanAvoid,
    },
  };
};

export const validateBatchQuestionsInput = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { isValid: false, error: 'Request body is required.' };
  }

  const { class_id, questions, quiz_id } = body;
  if (!class_id || typeof class_id !== 'string' || !isValidUUID(class_id.trim())) {
    return { isValid: false, error: 'Valid class_id is required.' };
  }

  if (!Array.isArray(questions) || questions.length === 0) {
    return { isValid: false, error: 'questions must be a non-empty array.' };
  }
  if (questions.length > 10) {
    return { isValid: false, error: 'Cannot save more than 10 questions in a single batch.' };
  }

  let cleanQuizId = null;
  if (quiz_id !== undefined && quiz_id !== null && quiz_id !== '') {
    if (typeof quiz_id !== 'string' || !isValidUUID(quiz_id.trim())) {
      return { isValid: false, error: 'Invalid quiz_id.' };
    }
    cleanQuizId = quiz_id.trim();
  }

  const validated = [];
  for (let i = 0; i < questions.length; i++) {
    const item = questions[i];
    if (!item || typeof item !== 'object') {
      return { isValid: false, error: `Question at index ${i} must be an object.` };
    }

    const res = validateCreateQuestionInput({
      ...item,
      class_id: class_id.trim(),
    });
    if (!res.isValid) {
      return { isValid: false, error: `Question at index ${i}: ${res.error}` };
    }

    const rawCheckStatus =
      typeof item.check_status === 'string'
        ? item.check_status.trim()
        : typeof item.check?.status === 'string'
          ? item.check.status.trim()
          : 'unverifiable';
    if (!VALID_CHECK_STATUSES.includes(rawCheckStatus)) {
      return {
        isValid: false,
        error: `Question at index ${i}: check_status must be one of ${VALID_CHECK_STATUSES.join(', ')}.`,
      };
    }

    validated.push({
      ...res.data,
      check_status: rawCheckStatus,
      rationale: typeof item.rationale === 'string' ? item.rationale.trim().slice(0, 300) : '',
    });
  }

  return {
    isValid: true,
    data: {
      class_id: class_id.trim(),
      questions: validated,
      quiz_id: cleanQuizId,
    },
  };
};
