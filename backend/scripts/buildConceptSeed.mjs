import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

export const DEFAULT_DATA_PATH = path.join(REPO_ROOT, 'supabase', 'seeds', 'concepts.data.json');
export const DEFAULT_OUTPUT_PATH = path.join(REPO_ROOT, 'supabase', 'seeds', 'concepts_seed.sql');

function sqlString(value) {
  if (value === null || value === undefined) {
    return 'NULL';
  }
  return `'${String(value).replace(/'/g, "''")}'`;
}

function sqlClassLevels(gradeBand) {
  if (typeof gradeBand !== 'string') return 'NULL';
  const levels = new Set();
  const pattern = /\b(Primary|JHS)\s*(\d+)(?:\s*[–-]\s*(\d+))?/gi;
  for (const match of gradeBand.matchAll(pattern)) {
    const prefix = match[1].toLowerCase() === 'primary' ? 'primary' : 'jhs';
    const start = Number(match[2]);
    const end = Number(match[3] || start);
    const max = prefix === 'primary' ? 6 : 3;
    for (let level = start; level <= end && level <= max; level += 1) {
      if (level >= 1) levels.add(`${prefix}_${level}`);
    }
  }
  if (!levels.size) return 'NULL';
  return `ARRAY[${[...levels].map(sqlString).join(', ')}]`;
}

function normalizePrereq(prereq, defaultSubject) {
  if (typeof prereq === 'string') {
    return { subject: defaultSubject, name: prereq };
  }
  return { subject: prereq.subject, name: prereq.name };
}

/**
 * Generates idempotent PostgreSQL seed SQL from concepts.data.json.
 * Resolves all parent and prerequisite relationships by (subject, name) lookup —
 * never hard-codes UUIDs.
 */
export function buildConceptSeedSql(data) {
  const lines = [
    '-- =============================================================================',
    '-- GapMap — DRAFT Concept Graph Seed (supabase/seeds/concepts_seed.sql)',
    '-- =============================================================================',
    '-- STATUS: DRAFT — needs review by a practising teacher before pilot.',
    '--         Do NOT present this seed as official NaCCA curriculum.',
    '--',
    '-- GENERATED FILE — edit supabase/seeds/concepts.data.json and re-run:',
    '--   node backend/scripts/buildConceptSeed.mjs',
    '--',
    '-- Prerequisites: Apply supabase/migrations/0009_concepts.sql and 0015_class_levels_and_school_concepts.sql first.',
    '-- Idempotency:   Safe to re-run. Uses ON CONFLICT and name-based lookups',
    '--                (never hard-coded UUIDs).',
    '-- =============================================================================',
    '',
    'BEGIN;',
    '',
    '-- -----------------------------------------------------------------------------',
    '-- 1. Subject aliases',
    '-- -----------------------------------------------------------------------------',
  ];

  const aliases = Array.isArray(data.aliases) ? data.aliases : [];
  if (aliases.length > 0) {
    lines.push('INSERT INTO public.subject_aliases (alias, concept_subject)');
    lines.push('VALUES');
    aliases.forEach((entry, idx) => {
      const suffix = idx === aliases.length - 1 ? '' : ',';
      lines.push(`  (${sqlString(entry.alias)}, ${sqlString(entry.concept_subject)})${suffix}`);
    });
    lines.push('ON CONFLICT (alias) DO UPDATE');
    lines.push('  SET concept_subject = EXCLUDED.concept_subject;');
    lines.push('');
  }

  lines.push('-- -----------------------------------------------------------------------------');
  lines.push('-- 2. Concepts (insert or update description / grade_band; parents wired below)');
  lines.push('-- -----------------------------------------------------------------------------');

  const concepts = Array.isArray(data.concepts) ? data.concepts : [];
  if (concepts.length > 0) {
    lines.push('INSERT INTO public.concepts (subject, name, description, grade_band, class_levels)');
    lines.push('VALUES');
    concepts.forEach((c, idx) => {
      const suffix = idx === concepts.length - 1 ? '' : ',';
      lines.push(
        `  (${sqlString(c.subject)}, ${sqlString(c.name)}, ${sqlString(c.description ?? null)}, ${sqlString(c.grade_band ?? null)}, ${sqlClassLevels(c.grade_band)})${suffix}`
      );
    });
    lines.push('ON CONFLICT (subject, name) WHERE school_id IS NULL DO UPDATE');
    lines.push('  SET description = EXCLUDED.description,');
    lines.push('      grade_band  = EXCLUDED.grade_band,');
    lines.push('      class_levels = EXCLUDED.class_levels;');
    lines.push('');
  }

  lines.push('-- -----------------------------------------------------------------------------');
  lines.push('-- 3. Parent -> child links (resolved by subject + name)');
  lines.push('-- -----------------------------------------------------------------------------');

  const childLinks = concepts.filter((c) => c.parent !== null && c.parent !== undefined);
  if (childLinks.length > 0) {
    lines.push('UPDATE public.concepts AS child');
    lines.push('SET parent_id = parent.id');
    lines.push('FROM (');
    lines.push('  VALUES');
    childLinks.forEach((c, idx) => {
      const suffix = idx === childLinks.length - 1 ? '' : ',';
      lines.push(
        `    (${sqlString(c.subject)}, ${sqlString(c.name)}, ${sqlString(c.parent)})${suffix}`
      );
    });
    lines.push(') AS mapping(subject, child_name, parent_name)');
    lines.push('JOIN public.concepts AS parent');
    lines.push('  ON parent.subject = mapping.subject');
    lines.push(' AND parent.name    = mapping.parent_name');
    lines.push(' AND parent.school_id IS NULL');
    lines.push('WHERE child.subject = mapping.subject');
    lines.push('  AND child.name    = mapping.child_name');
    lines.push('  AND child.school_id IS NULL;');
    lines.push('');
  }

  lines.push('-- -----------------------------------------------------------------------------');
  lines.push('-- 4. Prerequisite links (intra-subject and cross-subject, resolved by name)');
  lines.push('-- -----------------------------------------------------------------------------');

  const prereqRows = [];
  for (const c of concepts) {
    const prereqs = Array.isArray(c.prerequisites) ? c.prerequisites : [];
    for (const p of prereqs) {
      const resolved = normalizePrereq(p, c.subject);
      prereqRows.push({
        conceptSubject: c.subject,
        conceptName: c.name,
        prereqSubject: resolved.subject,
        prereqName: resolved.name,
      });
    }
  }

  if (prereqRows.length > 0) {
    lines.push('INSERT INTO public.concept_prerequisites (concept_id, prerequisite_id)');
    lines.push('SELECT c.id, pre.id');
    lines.push('FROM (');
    lines.push('  VALUES');
    prereqRows.forEach((edge, idx) => {
      const suffix = idx === prereqRows.length - 1 ? '' : ',';
      lines.push(
        `    (${sqlString(edge.conceptSubject)}, ${sqlString(edge.conceptName)}, ${sqlString(edge.prereqSubject)}, ${sqlString(edge.prereqName)})${suffix}`
      );
    });
    lines.push(') AS edges(concept_subject, concept_name, prereq_subject, prereq_name)');
    lines.push('JOIN public.concepts AS c');
    lines.push('  ON c.subject = edges.concept_subject');
    lines.push(' AND c.name    = edges.concept_name');
    lines.push(' AND c.school_id IS NULL');
    lines.push('JOIN public.concepts AS pre');
    lines.push('  ON pre.subject = edges.prereq_subject');
    lines.push(' AND pre.name    = edges.prereq_name');
    lines.push(' AND pre.school_id IS NULL');
    lines.push('ON CONFLICT (concept_id, prerequisite_id) DO NOTHING;');
    lines.push('');
  }

  lines.push('COMMIT;');
  lines.push('');

  return lines.join('\n');
}

export function generateSeedFile({
  dataPath = DEFAULT_DATA_PATH,
  outputPath = DEFAULT_OUTPUT_PATH,
} = {}) {
  const raw = fs.readFileSync(dataPath, 'utf8');
  const data = JSON.parse(raw);
  const sql = buildConceptSeedSql(data);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, sql, 'utf8');
  return { dataPath, outputPath, conceptCount: data.concepts?.length ?? 0 };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const result = generateSeedFile();
  console.log(
    `Generated ${path.relative(REPO_ROOT, result.outputPath)} (${result.conceptCount} concepts) from ${path.relative(REPO_ROOT, result.dataPath)}.`
  );
}
