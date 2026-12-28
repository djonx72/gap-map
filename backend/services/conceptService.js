import supabaseAdmin from '../lib/supabaseAdmin.js';

export const CACHE_TTL_MS = 5 * 60 * 1000;

const aliasCache = new Map();
const conceptsCache = new Map();
const contextCache = new Map();

function getCached(cache, key) {
  const entry = cache.get(key);
  if (!entry) return { hit: false, value: undefined };
  if (Date.now() >= entry.expiresAt) {
    cache.delete(key);
    return { hit: false, value: undefined };
  }
  return { hit: true, value: entry.value };
}

function setCached(cache, key, value) {
  cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

export function clearConceptCache() {
  aliasCache.clear();
  conceptsCache.clear();
  contextCache.clear();
}

/**
 * Pure normalisation for subject aliases:
 * trims leading/trailing whitespace, lowercases, and collapses internal
 * whitespace runs into single spaces.
 */
export function normalizeSubjectAlias(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function canonicalizeUnknownSubject(raw) {
  const normalized = normalizeSubjectAlias(raw);
  if (!normalized) return null;
  return normalized.replace(/(^|[\s/-])([a-z\p{L}])/gu, (_, separator, first) => `${separator}${first.toUpperCase()}`);
}

function dbError(context, message, publicMessage) {
  console.error(`[conceptService.${context}] DB error:`, message);
  const err = new Error(`DB query failed in ${context}`);
  err.statusCode = 500;
  err.publicMessage = publicMessage;
  return err;
}

/**
 * Resolves a free-text class subject through `public.subject_aliases`.
 * Returns the canonical `concepts.subject` string. Subjects without a curated
 * alias use deterministic title casing of their normalized label, so
 * case/spacing variants cannot create multiple subject keys.
 * Cached in memory for 5 minutes.
 */
export async function resolveConceptSubject(classSubject) {
  const normalized = normalizeSubjectAlias(classSubject);
  if (!normalized) return null;

  const cached = getCached(aliasCache, normalized);
  if (cached.hit) return cached.value;

  const { data, error } = await supabaseAdmin
    .from('subject_aliases')
    .select('concept_subject')
    .eq('alias', normalized)
    .maybeSingle();

  if (error) {
    throw dbError(
      'resolveConceptSubject',
      error.message,
      'Unable to resolve subject right now. Please try again.'
    );
  }

  const resolved = data?.concept_subject ?? canonicalizeUnknownSubject(classSubject);
  setCached(aliasCache, normalized, resolved);
  return resolved;
}

/**
 * Returns `{ subject, concepts }` for a free-text subject query, scoped to
 * shared concepts and the caller's school, then filtered by class level.
 * Subjects without a seeded graph return their own label and an empty list.
 * Concepts are ordered by `parent_id` ascending (nulls last), then `name` ascending.
 * Cached in memory for 5 minutes.
 */
export async function getConceptsForSubject(rawSubject, { classLevel = null, schoolId = null } = {}) {
  const resolvedSubject = await resolveConceptSubject(rawSubject);
  if (!resolvedSubject) {
    return { subject: null, concepts: [] };
  }

  const cacheKey = `${resolvedSubject}|${classLevel || '*'}|${schoolId || 'shared'}`;
  const cached = getCached(conceptsCache, cacheKey);
  if (cached.hit) {
    return { subject: resolvedSubject, concepts: cached.value };
  }

  const { data, error } = await supabaseAdmin
    .from('concepts')
    .select('id, name, description, parent_id, grade_band, class_levels, school_id')
    .eq('subject', resolvedSubject)
    .order('parent_id', { ascending: true })
    .order('name', { ascending: true });

  if (error) {
    throw dbError(
      'getConceptsForSubject',
      error.message,
      'Unable to load concepts right now. Please try again.'
    );
  }

  const concepts = (data || []).filter((concept) =>
    (!concept.school_id || concept.school_id === schoolId) &&
    (!classLevel || !concept.class_levels || concept.class_levels.includes(classLevel))
  ).map(({ class_levels: _levels, school_id: _schoolId, ...concept }) => concept);
  setCached(conceptsCache, cacheKey, concepts);
  return { subject: resolvedSubject, concepts };
}

/**
 * Loads the concept graph context for a canonical `conceptSubject`, ready for
 * AI prompt construction:
 *   - `concepts`: array of concept rows for `conceptSubject`
 *   - `byId`: Map<conceptId, concept> (includes subject concepts and any
 *     referenced cross-subject prerequisite concepts)
 *   - `prerequisitesById`: Map<conceptId, concept[]> (prerequisite concept
 *     objects for each concept in `concepts`)
 * Cached in memory for 5 minutes.
 */
export async function loadConceptContext(conceptSubject, { classLevel = null, schoolId = null } = {}) {
  if (typeof conceptSubject !== 'string' || !conceptSubject.trim()) {
    return {
      concepts: [],
      byId: new Map(),
      prerequisitesById: new Map(),
    };
  }

  const canonicalSubject = conceptSubject.trim();
  const cacheKey = `${canonicalSubject}|${classLevel || '*'}|${schoolId || 'shared'}`;
  const cached = getCached(contextCache, cacheKey);
  if (cached.hit) {
    return cached.value;
  }

  const { data: conceptRows, error: conceptsError } = await supabaseAdmin
    .from('concepts')
    .select('id, subject, name, description, parent_id, grade_band, class_levels, school_id')
    .eq('subject', canonicalSubject)
    .order('parent_id', { ascending: true })
    .order('name', { ascending: true });

  if (conceptsError) {
    throw dbError(
      'loadConceptContext',
      conceptsError.message,
      'Unable to load concept context right now. Please try again.'
    );
  }

  const concepts = (conceptRows || []).filter((concept) =>
    (!concept.school_id || concept.school_id === schoolId) &&
    (!classLevel || !concept.class_levels || concept.class_levels.includes(classLevel))
  );
  const byId = new Map();
  const prerequisitesById = new Map();

  for (const c of concepts) {
    byId.set(c.id, c);
    prerequisitesById.set(c.id, []);
  }

  if (concepts.length === 0) {
    const empty = { concepts, byId, prerequisitesById };
    setCached(contextCache, cacheKey, empty);
    return empty;
  }

  const conceptIds = concepts.map((c) => c.id);
  const { data: edgeRows, error: edgesError } = await supabaseAdmin
    .from('concept_prerequisites')
    .select('concept_id, prerequisite_id')
    .in('concept_id', conceptIds);

  if (edgesError) {
    throw dbError(
      'loadConceptContext',
      edgesError.message,
      'Unable to load concept prerequisites right now. Please try again.'
    );
  }

  const edges = edgeRows || [];
  const missingPrereqIds = [
    ...new Set(
      edges
        .map((e) => e.prerequisite_id)
        .filter((id) => id && !byId.has(id))
    ),
  ];

  if (missingPrereqIds.length > 0) {
    const { data: crossRows, error: crossError } = await supabaseAdmin
      .from('concepts')
      .select('id, subject, name, description, parent_id, grade_band, class_levels, school_id')
      .in('id', missingPrereqIds);

    if (crossError) {
      throw dbError(
        'loadConceptContext',
        crossError.message,
        'Unable to load prerequisite concepts right now. Please try again.'
      );
    }

    for (const c of crossRows || []) {
      if (!c.school_id || c.school_id === schoolId) byId.set(c.id, c);
    }
  }

  for (const edge of edges) {
    const list = prerequisitesById.get(edge.concept_id);
    const prereq = byId.get(edge.prerequisite_id);
    if (list && prereq) {
      list.push(prereq);
    }
  }

  for (const list of prerequisitesById.values()) {
    list.sort((a, b) => {
      if (a.subject !== b.subject) return a.subject.localeCompare(b.subject);
      return a.name.localeCompare(b.name);
    });
  }

  const context = { concepts, byId, prerequisitesById };
  setCached(contextCache, cacheKey, context);
  return context;
}

export async function createSchoolConcept({ subject, classLevel, schoolId, createdBy, name }) {
  const cleanName = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
  if (!cleanName || cleanName.length > 120) {
    const err = new Error('Concept name must be between 1 and 120 characters.');
    err.statusCode = 400;
    err.publicMessage = err.message;
    throw err;
  }
  if (!schoolId) {
    const err = new Error('A school is required to add a school concept.');
    err.statusCode = 400;
    err.publicMessage = 'Your account must be linked to a school to add concepts.';
    throw err;
  }

  const { data, error } = await supabaseAdmin
    .from('concepts')
    .insert({
      subject,
      name: cleanName,
      class_levels: classLevel ? [classLevel] : null,
      school_id: schoolId,
      created_by: createdBy,
    })
    .select('id, name, description, parent_id, grade_band, class_levels, school_id')
    .single();

  if (error) {
    if (error.code === '23505') {
      const err = new Error('A concept with this name already exists for this subject in your school.');
      err.statusCode = 409;
      err.publicMessage = err.message;
      throw err;
    }
    throw dbError('createSchoolConcept', error.message, 'Unable to add this concept right now. Please try again.');
  }
  clearConceptCache();
  return data;
}
