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
 * alias use their trimmed class label, so any school subject can use the
 * analysis pipeline while its concept graph is being built.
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

  const resolved = data?.concept_subject ?? classSubject.trim();
  setCached(aliasCache, normalized, resolved);
  return resolved;
}

/**
 * Returns `{ subject, concepts }` for a free-text subject query.
 * Unknown subjects return `{ subject: null, concepts: [] }`.
 * Concepts are ordered by `parent_id` ascending (nulls last), then `name` ascending.
 * Cached in memory for 5 minutes.
 */
export async function getConceptsForSubject(rawSubject) {
  const resolvedSubject = await resolveConceptSubject(rawSubject);
  if (!resolvedSubject) {
    return { subject: null, concepts: [] };
  }

  const cached = getCached(conceptsCache, resolvedSubject);
  if (cached.hit) {
    return { subject: resolvedSubject, concepts: cached.value };
  }

  const { data, error } = await supabaseAdmin
    .from('concepts')
    .select('id, name, description, parent_id, grade_band')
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

  const concepts = data || [];
  setCached(conceptsCache, resolvedSubject, concepts);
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
export async function loadConceptContext(conceptSubject) {
  if (typeof conceptSubject !== 'string' || !conceptSubject.trim()) {
    return {
      concepts: [],
      byId: new Map(),
      prerequisitesById: new Map(),
    };
  }

  const key = conceptSubject.trim();
  const cached = getCached(contextCache, key);
  if (cached.hit) {
    return cached.value;
  }

  const { data: conceptRows, error: conceptsError } = await supabaseAdmin
    .from('concepts')
    .select('id, subject, name, description, parent_id, grade_band')
    .eq('subject', key)
    .order('parent_id', { ascending: true })
    .order('name', { ascending: true });

  if (conceptsError) {
    throw dbError(
      'loadConceptContext',
      conceptsError.message,
      'Unable to load concept context right now. Please try again.'
    );
  }

  const concepts = conceptRows || [];
  const byId = new Map();
  const prerequisitesById = new Map();

  for (const c of concepts) {
    byId.set(c.id, c);
    prerequisitesById.set(c.id, []);
  }

  if (concepts.length === 0) {
    const empty = { concepts, byId, prerequisitesById };
    setCached(contextCache, key, empty);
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
      .select('id, subject, name, description, parent_id, grade_band')
      .in('id', missingPrereqIds);

    if (crossError) {
      throw dbError(
        'loadConceptContext',
        crossError.message,
        'Unable to load prerequisite concepts right now. Please try again.'
      );
    }

    for (const c of crossRows || []) {
      byId.set(c.id, c);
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
  setCached(contextCache, key, context);
  return context;
}
