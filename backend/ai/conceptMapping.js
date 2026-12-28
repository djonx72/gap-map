// backend/ai/conceptMapping.js
// Deterministic per-request short-code assignment (C1, C2, ...) and
// mapping of model-returned concept codes back to database concept UUIDs.

const MAX_SUGGESTED_CONCEPT_LEN = 80;
const CONTROL_CHARS_RE = /[\x00-\x1F\x7F]/g;

/**
 * Strips ASCII control characters, trims, and caps suggested_concept at 80 chars.
 * Returns null if empty or not a string.
 */
export function cleanSuggestedConcept(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(CONTROL_CHARS_RE, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_SUGGESTED_CONCEPT_LEN);
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Assigns deterministic short codes (C1, C2, ...) to concepts in a
 * `loadConceptContext` result without ever exposing UUIDs to the model.
 *
 * Includes any cross-subject prerequisite concepts referenced by the subject's
 * concepts so that prerequisite codes always resolve and can be chosen as root gaps.
 *
 * @param {{ concepts?: Array, byId?: Map, prerequisitesById?: Map } | null | undefined} conceptContext
 * @returns {{
 *   hasList: boolean,
 *   entries: Array<{ code: string, name: string, parentName: string | null, subject: string, isCrossSubject: boolean, prereqCodes: string[] }>,
 *   codeToId: Map<string, string>,
 *   idToCode: Map<string, string>,
 *   entryById: Map<string, Object>
 * }}
 */
export function assignConceptCodes(conceptContext) {
  const concepts = Array.isArray(conceptContext?.concepts) ? conceptContext.concepts : [];
  if (concepts.length === 0) {
    return {
      hasList: false,
      entries: [],
      codeToId: new Map(),
      idToCode: new Map(),
      entryById: new Map(),
    };
  }

  const byId = conceptContext.byId instanceof Map ? conceptContext.byId : new Map();
  const prerequisitesById =
    conceptContext.prerequisitesById instanceof Map ? conceptContext.prerequisitesById : new Map();

  const subjectIds = new Set(concepts.map((c) => c.id));

  // Collect any cross-subject prerequisites referenced by this subject's concepts
  const crossSubjectMap = new Map();
  for (const c of concepts) {
    const prereqs = prerequisitesById.get(c.id) || [];
    for (const p of prereqs) {
      if (p && p.id && !subjectIds.has(p.id) && !crossSubjectMap.has(p.id)) {
        crossSubjectMap.set(p.id, p);
      }
    }
  }

  const getParentName = (c) => {
    if (!c.parent_id) return '';
    return byId.get(c.parent_id)?.name ?? '';
  };

  // Deterministic ordering independent of UUIDs:
  // subject concepts first (by parent name, then concept name),
  // followed by cross-subject prerequisites (by subject, then concept name).
  const sortedPrimary = [...concepts].sort((a, b) => {
    const pa = getParentName(a);
    const pb = getParentName(b);
    if (pa !== pb) return pa.localeCompare(pb);
    return a.name.localeCompare(b.name);
  });

  const sortedCross = [...crossSubjectMap.values()].sort((a, b) => {
    if (a.subject !== b.subject) return a.subject.localeCompare(b.subject);
    return a.name.localeCompare(b.name);
  });

  const ordered = [
    ...sortedPrimary.map((c) => ({ concept: c, isCrossSubject: false })),
    ...sortedCross.map((c) => ({ concept: c, isCrossSubject: true })),
  ];

  const codeToId = new Map();
  const idToCode = new Map();

  ordered.forEach(({ concept }, index) => {
    const code = `C${index + 1}`;
    codeToId.set(code, concept.id);
    idToCode.set(concept.id, code);
  });

  const entryById = new Map();
  const entries = ordered.map(({ concept, isCrossSubject }) => {
    const code = idToCode.get(concept.id);
    const parentName = concept.parent_id ? (byId.get(concept.parent_id)?.name ?? null) : null;
    const prereqs = prerequisitesById.get(concept.id) || [];
    const prereqCodes = prereqs
      .map((p) => idToCode.get(p.id))
      .filter(Boolean);

    const entry = {
      code,
      name: concept.name,
      parentName,
      subject: concept.subject,
      isCrossSubject,
      prereqCodes,
    };
    entryById.set(concept.id, entry);
    return entry;
  });

  return {
    hasList: true,
    entries,
    codeToId,
    idToCode,
    entryById,
  };
}

/**
 * Maps a model-returned concept code + optional suggestion back to database fields.
 *
 * Rules:
 * - No list (`hasList === false`) -> keep a model-suggested concept label for
 *   subjects whose curated graph has not been seeded yet.
 * - Valid code in `codeToId` -> `{ concept_id, concept_flagged: false, suggested_concept: null }`.
 * - Code not in `codeToId` (invented) -> `{ concept_id: null, concept_flagged: true, suggested_concept }`.
 * - Null/empty code with list present -> `{ concept_id: null, concept_flagged: true, suggested_concept }`.
 */
export function mapConcept({ code, suggested, codeToId, hasList }) {
  if (!hasList) {
    return {
      concept_id: null,
      concept_flagged: Boolean(cleanSuggestedConcept(suggested)),
      suggested_concept: cleanSuggestedConcept(suggested),
    };
  }

  const cleanedSuggested = cleanSuggestedConcept(suggested);
  const normalizedCode =
    typeof code === 'string' ? code.trim().toUpperCase() : '';

  if (normalizedCode && codeToId instanceof Map && codeToId.has(normalizedCode)) {
    return {
      concept_id: codeToId.get(normalizedCode),
      concept_flagged: false,
      suggested_concept: null,
    };
  }

  return {
    concept_id: null,
    concept_flagged: true,
    suggested_concept: cleanedSuggested,
  };
}
