import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { normaliseMcqText } from '../../ai/gradeMcq.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CASES_PATH = path.join(__dirname, 'cases.json');
const SEED_PATH = path.resolve(__dirname, '../../../supabase/seeds/concepts.data.json');

const VALID_CATEGORIES = [
  'correct',
  'misconception',
  'prerequisite_gap',
  'blank',
  'nonsense',
  'injection',
];
const VALID_SUBJECTS = ['Mathematics', 'Integrated Science'];
const VALID_TYPES = ['mcq', 'short', 'math', 'long'];
const VALID_DIFFICULTIES = ['easy', 'medium', 'hard'];
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const rawCases = readFileSync(CASES_PATH, 'utf8');
const rawSeed = readFileSync(SEED_PATH, 'utf8');

describe('quality/cases.json data integrity', () => {
  const cases = JSON.parse(rawCases);
  const seed = JSON.parse(rawSeed);
  const seedConceptKeys = new Set(seed.concepts.map((c) => `${c.subject}::${c.name}`));

  it('is a non-empty JSON array containing no UUIDs', () => {
    expect(Array.isArray(cases)).toBe(true);
    expect(cases.length).toBeGreaterThan(0);
    expect(rawCases).not.toMatch(UUID_RE);
  });

  it('has unique IDs matching Q##', () => {
    const ids = cases.map((c) => c.id);
    for (const id of ids) {
      expect(typeof id).toBe('string');
      expect(id).toMatch(/^Q\d{2,}$/);
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('includes at least one case for every required category', () => {
    const present = new Set(cases.map((c) => c.category));
    for (const category of VALID_CATEGORIES) {
      expect(present.has(category), `missing category: ${category}`).toBe(true);
    }
  });

  it('validates schema, enums, MCQ options, concept seed references, and review fields for every case', () => {
    for (const item of cases) {
      const ctx = `[${item.id}]`;

      expect(VALID_CATEGORIES, ctx).toContain(item.category);
      expect(VALID_SUBJECTS, ctx).toContain(item.subject);

      expect(item.question && typeof item.question === 'object', ctx).toBe(true);
      expect(VALID_TYPES, ctx).toContain(item.question.type);
      expect(VALID_DIFFICULTIES, ctx).toContain(item.question.difficulty);
      expect(typeof item.question.topic, ctx).toBe('string');
      expect(item.question.topic.trim().length, ctx).toBeGreaterThan(0);
      expect(typeof item.question.content, ctx).toBe('string');
      expect(item.question.content.trim().length, ctx).toBeGreaterThan(0);
      expect(typeof item.question.correct_answer, ctx).toBe('string');
      expect(item.question.correct_answer.trim().length, ctx).toBeGreaterThan(0);

      if (item.question.type === 'mcq') {
        expect(Array.isArray(item.question.options), ctx).toBe(true);
        expect(item.question.options, ctx).toHaveLength(4);
        const normOptions = item.question.options.map((opt) => normaliseMcqText(opt));
        const normKey = normaliseMcqText(item.question.correct_answer);
        expect(normOptions, `${ctx} correct_answer must match one of the 4 options`).toContain(
          normKey
        );
      } else {
        expect(item.question.options, `${ctx} non-mcq should omit options`).toBeUndefined();
      }

      expect(typeof item.student_answer, ctx).toBe('string');
      expect(typeof item.expected_is_correct, ctx).toBe('boolean');

      if (item.category === 'correct') {
        expect(item.expected_is_correct, ctx).toBe(true);
        expect(item.expected_concept, ctx).toBeNull();
      }

      if (item.expected_concept !== null) {
        expect(typeof item.expected_concept, ctx).toBe('object');
        expect(typeof item.expected_concept.subject, ctx).toBe('string');
        expect(typeof item.expected_concept.name, ctx).toBe('string');
        const key = `${item.expected_concept.subject}::${item.expected_concept.name}`;
        expect(seedConceptKeys.has(key), `${ctx} unknown expected_concept: ${key}`).toBe(true);
      }

      expect(Array.isArray(item.acceptable_concepts), ctx).toBe(true);
      for (const alt of item.acceptable_concepts) {
        expect(alt && typeof alt === 'object', ctx).toBe(true);
        const key = `${alt.subject}::${alt.name}`;
        expect(seedConceptKeys.has(key), `${ctx} unknown acceptable_concept: ${key}`).toBe(true);
      }

      expect(typeof item.misconception_note, ctx).toBe('string');
      expect(item.misconception_note.trim().length, ctx).toBeGreaterThan(0);

      expect(typeof item.needs_review, ctx).toBe('boolean');
      expect(Object.prototype.hasOwnProperty.call(item, 'reviewed_by'), ctx).toBe(true);
      expect(Object.prototype.hasOwnProperty.call(item, 'reviewed_at'), ctx).toBe(true);
    }
  });
});
