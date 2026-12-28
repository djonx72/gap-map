const stripHtmlTags = (str) => str.replace(/<[^>]*>/g, '');
export const CLASS_LEVELS = Object.freeze([
  'primary_1', 'primary_2', 'primary_3', 'primary_4', 'primary_5', 'primary_6',
  'jhs_1', 'jhs_2', 'jhs_3',
]);

export const validateCreateClassInput = (body) => {
  if (!body) return { isValid: false, error: 'Request body is required.' };
  
  let { name, subject, class_level } = body;
  
  if (!name || typeof name !== 'string') return { isValid: false, error: 'Name is required and must be a string.' };
  if (!subject || typeof subject !== 'string') return { isValid: false, error: 'Subject is required and must be a string.' };
  if (!CLASS_LEVELS.includes(class_level)) return { isValid: false, error: 'A valid class level is required.' };
  
  name = stripHtmlTags(name).trim();
  subject = stripHtmlTags(subject).trim();
  
  if (name.length === 0) return { isValid: false, error: 'Name cannot be empty.' };
  if (subject.length === 0) return { isValid: false, error: 'Subject cannot be empty.' };
  
  if (name.length > 200) return { isValid: false, error: 'Name cannot exceed 200 characters.' };
  if (subject.length > 200) return { isValid: false, error: 'Subject cannot exceed 200 characters.' };
  
  return { isValid: true, data: { name, subject, class_level } };
};

export const validateUpdateClassInput = (body) => {
  if (!body || typeof body !== 'object') {
    return { isValid: false, error: 'Request body is required.' };
  }

  const hasName = Object.prototype.hasOwnProperty.call(body, 'name');
  const hasSubject = Object.prototype.hasOwnProperty.call(body, 'subject');
  const hasClassLevel = Object.prototype.hasOwnProperty.call(body, 'class_level');

  if (!hasName && !hasSubject && !hasClassLevel) {
    return { isValid: false, error: 'Provide at least one field to update (name, subject or class level).' };
  }

  const data = {};

  if (hasName) {
    if (typeof body.name !== 'string') {
      return { isValid: false, error: 'Name must be a string.' };
    }
    const name = stripHtmlTags(body.name).trim();
    if (name.length === 0) return { isValid: false, error: 'Name cannot be empty.' };
    if (name.length > 200) return { isValid: false, error: 'Name cannot exceed 200 characters.' };
    data.name = name;
  }

  if (hasSubject) {
    if (typeof body.subject !== 'string') {
      return { isValid: false, error: 'Subject must be a string.' };
    }
    const subject = stripHtmlTags(body.subject).trim();
    if (subject.length === 0) return { isValid: false, error: 'Subject cannot be empty.' };
    if (subject.length > 200) return { isValid: false, error: 'Subject cannot exceed 200 characters.' };
    data.subject = subject;
  }

  if (hasClassLevel) {
    if (!CLASS_LEVELS.includes(body.class_level)) {
      return { isValid: false, error: 'A valid class level is required.' };
    }
    data.class_level = body.class_level;
  }

  return { isValid: true, data };
};

export const isValidUUID = (value) => {
  if (typeof value !== 'string') return false;
  const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
  return uuidRegex.test(value);
};

export const validateJoinClassInput = (body) => {
  if (!body) return { isValid: false, error: 'Request body is required.' };
  
  let { class_code } = body;
  if (!class_code || typeof class_code !== 'string') {
    return { isValid: false, error: 'class_code is required and must be a string.' };
  }
  
  class_code = class_code.toUpperCase().trim();
  if (class_code.length === 0) {
    return { isValid: false, error: 'class_code cannot be empty.' };
  }

  // Class codes are exactly 6 uppercase alphanumeric characters (excluding I, O, 0, 1)
  if (!/^[A-Z0-9]{6}$/.test(class_code)) {
    return { isValid: false, error: 'Invalid class code format. Must be 6 alphanumeric characters.' };
  }
  
  return { isValid: true, data: { class_code } };
};
