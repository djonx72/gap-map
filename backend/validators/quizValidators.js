import { isValidUUID } from './classValidators.js';

export const VALID_QUIZ_STATUSES = ['draft', 'published', 'closed'];
const RELEASE_OPTIONS = ['never', 'submitted', 'closed'];

function validateAttemptSettings(body) {
  const settings = {};
  if (Object.hasOwn(body, 'max_attempts')) {
    if (!Number.isInteger(body.max_attempts) || body.max_attempts < 1 || body.max_attempts > 10) {
      return { isValid: false, error: 'max_attempts must be an integer between 1 and 10.' };
    }
    settings.max_attempts = body.max_attempts;
  }
  if (Object.hasOwn(body, 'show_correct_after')) {
    if (!RELEASE_OPTIONS.includes(body.show_correct_after)) {
      return { isValid: false, error: 'show_correct_after must be never, submitted, or closed.' };
    }
    settings.show_correct_after = body.show_correct_after;
  }
  if (Object.hasOwn(body, 'followups_enabled')) {
    if (typeof body.followups_enabled !== 'boolean') {
      return { isValid: false, error: 'followups_enabled must be a boolean.' };
    }
    settings.followups_enabled = body.followups_enabled;
  }
  return { isValid: true, settings };
}

/**
 * Parses an optional ISO-8601 date value for due_at.
 * Accepts null, undefined, or empty string (normalized to null),
 * or a valid ISO date string (normalized to ISO string).
 */
const parseOptionalDueAt = (raw) => {
  if (raw === undefined || raw === null || raw === '') {
    return { isValid: true, value: null };
  }
  if (typeof raw !== 'string') {
    return { isValid: false, error: 'due_at must be a valid ISO date string or null.' };
  }
  const trimmed = raw.trim();
  if (trimmed === '') {
    return { isValid: true, value: null };
  }
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) {
    return { isValid: false, error: 'due_at must be a valid ISO date string or null.' };
  }
  return { isValid: true, value: new Date(parsed).toISOString() };
};

export const validateCreateQuizInput = (body) => {
  if (!body || typeof body !== 'object') {
    return { isValid: false, error: 'Request body is required.' };
  }

  let { class_id, title, due_at } = body;

  if (!class_id || typeof class_id !== 'string' || !isValidUUID(class_id.trim())) {
    return { isValid: false, error: 'Invalid class ID.' };
  }
  class_id = class_id.trim();

  if (typeof title !== 'string') {
    return { isValid: false, error: 'Title is required and must be a string.' };
  }
  title = title.trim();
  if (title.length === 0) {
    return { isValid: false, error: 'Title cannot be empty.' };
  }
  if (title.length > 150) {
    return { isValid: false, error: 'Title cannot exceed 150 characters.' };
  }

  const dueResult = parseOptionalDueAt(due_at);
  if (!dueResult.isValid) {
    return { isValid: false, error: dueResult.error };
  }
  const attempts = validateAttemptSettings(body);
  if (!attempts.isValid) return attempts;

  return {
    isValid: true,
    data: {
      class_id,
      title,
      due_at: dueResult.value,
      ...attempts.settings,
    },
  };
};

export const validateUpdateQuizInput = (body) => {
  if (!body || typeof body !== 'object') {
    return { isValid: false, error: 'Request body is required.' };
  }

  const patch = {};
  let hasField = false;
  const attempts = validateAttemptSettings(body);
  if (!attempts.isValid) return attempts;
  Object.assign(patch, attempts.settings);
  if (Object.keys(attempts.settings).length) hasField = true;

  if (Object.prototype.hasOwnProperty.call(body, 'title')) {
    hasField = true;
    if (typeof body.title !== 'string') {
      return { isValid: false, error: 'Title must be a string.' };
    }
    const trimmed = body.title.trim();
    if (trimmed.length === 0) {
      return { isValid: false, error: 'Title cannot be empty.' };
    }
    if (trimmed.length > 150) {
      return { isValid: false, error: 'Title cannot exceed 150 characters.' };
    }
    patch.title = trimmed;
  }

  if (Object.prototype.hasOwnProperty.call(body, 'due_at')) {
    hasField = true;
    const dueResult = parseOptionalDueAt(body.due_at);
    if (!dueResult.isValid) {
      return { isValid: false, error: dueResult.error };
    }
    patch.due_at = dueResult.value;
  }

  if (Object.prototype.hasOwnProperty.call(body, 'status')) {
    hasField = true;
    if (typeof body.status !== 'string' || !VALID_QUIZ_STATUSES.includes(body.status.trim())) {
      return {
        isValid: false,
        error: `Invalid status. Must be one of: ${VALID_QUIZ_STATUSES.join(', ')}.`,
      };
    }
    patch.status = body.status.trim();
  }

  if (!hasField) {
    return { isValid: false, error: 'At least one quiz field is required.' };
  }

  return { isValid: true, data: patch };
};

export const validateAddQuizQuestionInput = (body) => {
  if (!body || typeof body !== 'object') {
    return { isValid: false, error: 'Request body is required.' };
  }

  const { question_id } = body;
  if (!question_id || typeof question_id !== 'string' || !isValidUUID(question_id.trim())) {
    return { isValid: false, error: 'Invalid question ID.' };
  }

  return {
    isValid: true,
    data: { question_id: question_id.trim() },
  };
};

export { isValidUUID };
