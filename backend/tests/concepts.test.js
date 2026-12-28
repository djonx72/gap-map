import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import { buildTestApp } from './helpers/buildTestApp.js';
import {
  normalizeSubjectAlias,
  canonicalizeUnknownSubject,
  CACHE_TTL_MS,
} from '../services/conceptService.js';
import {
  buildConceptSeedSql,
  DEFAULT_DATA_PATH,
  DEFAULT_OUTPUT_PATH,
} from '../scripts/buildConceptSeed.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

describe('normalizeSubjectAlias (pure)', () => {
  it('trims, lowercases, and collapses internal whitespace', () => {
    expect(normalizeSubjectAlias('  Core   Mathematics  ')).toBe('core mathematics');
    expect(normalizeSubjectAlias('MATHS')).toBe('maths');
    expect(normalizeSubjectAlias('\tIntegrated\n  Science\r\n')).toBe('integrated science');
    expect(normalizeSubjectAlias('  General\t\tScience ')).toBe('general science');
  });

  it('returns empty string for blank or non-string inputs', () => {
    expect(normalizeSubjectAlias('')).toBe('');
    expect(normalizeSubjectAlias('   \t\n  ')).toBe('');
    expect(normalizeSubjectAlias(null)).toBe('');
    expect(normalizeSubjectAlias(undefined)).toBe('');
    expect(normalizeSubjectAlias(123)).toBe('');
  });

  it('canonicalizes unseeded subjects with stable case and spacing', () => {
    expect(canonicalizeUnknownSubject('  hISTORY   of   GHANA ')).toBe('History Of Ghana');
    expect(canonicalizeUnknownSubject('')).toBeNull();
  });
});

describe('conceptService (resolveConceptSubject, caching, loadConceptContext)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves aliases case- and whitespace-insensitively and caches for 5 minutes', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T10:00:00Z'));

    const { db } = await buildTestApp();
    const conceptService = await import('../services/conceptService.js');
    conceptService.clearConceptCache();

    db.makeSubjectAlias('maths', 'Mathematics');
    db.makeSubjectAlias('core mathematics', 'Mathematics');
    db.resetCallCount();

    expect(await conceptService.resolveConceptSubject('  MATHS ')).toBe('Mathematics');
    expect(db.getCallCount()).toBe(1);

    // Same normalised alias hits in-memory cache (no new DB query)
    expect(await conceptService.resolveConceptSubject('maths')).toBe('Mathematics');
    expect(db.getCallCount()).toBe(1);

    // Unseeded subject labels remain usable and are cached too
    expect(await conceptService.resolveConceptSubject('History')).toBe('History');
    expect(db.getCallCount()).toBe(2);
    expect(await conceptService.resolveConceptSubject('  history ')).toBe('History');
    expect(db.getCallCount()).toBe(2);

    // Advance past 5-minute TTL -> cache expires and DB is queried again
    vi.advanceTimersByTime(CACHE_TTL_MS + 1000);
    expect(await conceptService.resolveConceptSubject('maths')).toBe('Mathematics');
    expect(db.getCallCount()).toBe(3);
  });

  it('resolves RME short forms and canonical spellings consistently, regardless of cache order', async () => {
    const { db } = await buildTestApp();
    const conceptService = await import('../services/conceptService.js');
    conceptService.clearConceptCache();
    db.makeSubjectAlias('rme', 'Religious and Moral Education');
    db.makeSubjectAlias('religious and moral education', 'Religious and Moral Education');
    db.resetCallCount();

    expect(await conceptService.resolveConceptSubject(' RME ')).toBe('Religious and Moral Education');
    expect(await conceptService.resolveConceptSubject('rme')).toBe('Religious and Moral Education');
    expect(await conceptService.resolveConceptSubject(' RELIGIOUS   AND MORAL EDUCATION ')).toBe('Religious and Moral Education');
    expect(db.getCallCount()).toBe(2);

    conceptService.clearConceptCache();
    db.resetCallCount();
    expect(await conceptService.resolveConceptSubject('hISTORY')).toBe('History');
    expect(await conceptService.resolveConceptSubject(' History ')).toBe('History');
    expect(db.getCallCount()).toBe(1);
  });

  it('loadConceptContext returns concepts, byId, and prerequisitesById including cross-subject links', async () => {
    const { db } = await buildTestApp();
    const conceptService = await import('../services/conceptService.js');
    conceptService.clearConceptCache();

    const mathLinear = db.makeConcept({
      subject: 'Mathematics',
      name: 'Solving linear equations',
      grade_band: 'JHS 1–2',
    });
    const sciParent = db.makeConcept({
      subject: 'Integrated Science',
      name: 'Diversity of Matter',
      grade_band: 'JHS 1–3',
    });
    const sciFormulae = db.makeConcept({
      subject: 'Integrated Science',
      name: 'Chemical formulae and valency',
      parent_id: sciParent.id,
      grade_band: 'JHS 2–3',
    });
    const sciBalancing = db.makeConcept({
      subject: 'Integrated Science',
      name: 'Balancing chemical equations',
      parent_id: sciParent.id,
      grade_band: 'JHS 2–3',
    });

    db.addConceptPrerequisite(sciBalancing.id, sciFormulae.id);
    db.addConceptPrerequisite(sciBalancing.id, mathLinear.id);

    const ctx = await conceptService.loadConceptContext('Integrated Science');

    expect(ctx.concepts).toHaveLength(3);
    expect(ctx.byId.get(sciBalancing.id)?.name).toBe('Balancing chemical equations');
    // Cross-subject prerequisite is also present in byId
    expect(ctx.byId.get(mathLinear.id)?.subject).toBe('Mathematics');

    const balancingPrereqs = ctx.prerequisitesById.get(sciBalancing.id);
    expect(balancingPrereqs).toHaveLength(2);
    expect(balancingPrereqs.map((p) => `${p.subject}:${p.name}`)).toEqual([
      'Integrated Science:Chemical formulae and valency',
      'Mathematics:Solving linear equations',
    ]);

    expect(ctx.prerequisitesById.get(sciParent.id)).toEqual([]);
  });

  it('loadConceptContext returns empty structures for empty or unknown subject', async () => {
    await buildTestApp();
    const conceptService = await import('../services/conceptService.js');
    conceptService.clearConceptCache();

    const emptyCtx = await conceptService.loadConceptContext('');
    expect(emptyCtx.concepts).toEqual([]);
    expect(emptyCtx.byId.size).toBe(0);
    expect(emptyCtx.prerequisitesById.size).toBe(0);

    const unknownCtx = await conceptService.loadConceptContext('French');
    expect(unknownCtx.concepts).toEqual([]);
    expect(unknownCtx.byId.size).toBe(0);
    expect(unknownCtx.prerequisitesById.size).toBe(0);
  });
});

describe('GET /concepts', () => {
  it('returns 401 when Authorization token is missing or invalid', async () => {
    const { app } = await buildTestApp();

    const missing = await request(app).get('/concepts?subject=Mathematics');
    expect(missing.status).toBe(401);

    const invalid = await request(app)
      .get('/concepts?subject=Mathematics')
      .set('Authorization', 'Bearer bad-token');
    expect(invalid.status).toBe(401);
  });

  it('returns 400 when subject query param is missing, blank, or over 100 chars', async () => {
    const { app, db, tokenFor } = await buildTestApp();
    const teacher = db.makeTeacher();

    const missing = await request(app)
      .get('/concepts')
      .set('Authorization', `Bearer ${tokenFor(teacher)}`);
    expect(missing.status).toBe(400);

    const blank = await request(app)
      .get('/concepts?subject=%20%20')
      .set('Authorization', `Bearer ${tokenFor(teacher)}`);
    expect(blank.status).toBe(400);

    const tooLong = await request(app)
      .get(`/concepts?subject=${'a'.repeat(101)}`)
      .set('Authorization', `Bearer ${tokenFor(teacher)}`);
    expect(tooLong.status).toBe(400);
  });

  it('returns resolved subject and concepts with exact response shape, ordered by parent_id then name, for both teachers and students', async () => {
    const { app, db, tokenFor } = await buildTestApp();
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });

    db.makeSubjectAlias('maths', 'Mathematics');
    const parentB = db.makeConcept({
      id: '00000000-0000-4000-8000-000000000002',
      subject: 'Mathematics',
      name: 'Number',
      description: 'Number strand',
      parent_id: null,
      grade_band: 'JHS 1–3',
    });
    const parentA = db.makeConcept({
      id: '00000000-0000-4000-8000-000000000001',
      subject: 'Mathematics',
      name: 'Algebra',
      description: 'Algebra strand',
      parent_id: null,
      grade_band: 'JHS 1–3',
    });
    db.makeConcept({
      subject: 'Mathematics',
      name: 'Solving linear equations',
      description: 'Linear equations in one variable',
      parent_id: parentA.id,
      grade_band: 'JHS 1–2',
    });
    db.makeConcept({
      subject: 'Mathematics',
      name: 'Algebraic expressions',
      description: 'Collecting like terms',
      parent_id: parentA.id,
      grade_band: 'JHS 1',
    });
    db.makeConcept({
      subject: 'Mathematics',
      name: 'Adding fractions',
      description: 'Common denominators',
      parent_id: parentB.id,
      grade_band: 'JHS 1',
    });
    // Another subject should not appear
    db.makeConcept({
      subject: 'Integrated Science',
      name: 'States of matter',
      parent_id: null,
      grade_band: 'JHS 1',
    });

    const teacherRes = await request(app)
      .get('/concepts?subject=%20MATHS%20')
      .set('Authorization', `Bearer ${tokenFor(teacher)}`);

    expect(teacherRes.status).toBe(200);
    expect(teacherRes.body.subject).toBe('Mathematics');
    expect(teacherRes.body.concepts).toHaveLength(5);

    // Exact keys per concept item
    for (const item of teacherRes.body.concepts) {
      expect(Object.keys(item).sort()).toEqual([
        'description',
        'grade_band',
        'id',
        'name',
        'parent_id',
      ]);
    }

    // Ordered by parent_id ASC (nulls last) then name ASC
    expect(teacherRes.body.concepts.map((c) => c.name)).toEqual([
      'Algebraic expressions',
      'Solving linear equations',
      'Adding fractions',
      'Algebra',
      'Number',
    ]);

    // Students can read too, and cached result avoids re-querying concepts
    db.resetCallCount();
    const studentRes = await request(app)
      .get('/concepts?subject=maths')
      .set('Authorization', `Bearer ${tokenFor(student)}`);

    expect(studentRes.status).toBe(200);
    expect(studentRes.body).toEqual(teacherRes.body);
    // Only profile lookup happened; alias + concepts were served from 5-min cache
    expect(db.getCallLog().map((entry) => entry.table)).toEqual(['profiles']);
  });

  it('returns an unseeded subject with an empty concept list', async () => {
    const { app, db, tokenFor } = await buildTestApp();
    const teacher = db.makeTeacher();

    const res = await request(app)
      .get('/concepts?subject=Social%20Studies')
      .set('Authorization', `Bearer ${tokenFor(teacher)}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      subject: 'Social Studies',
      concepts: [],
    });
  });
});

describe('DRAFT seed data integrity (supabase/seeds/concepts.data.json)', () => {
  const data = JSON.parse(fs.readFileSync(DEFAULT_DATA_PATH, 'utf8'));

  function nodeKey(subject, name) {
    return `${subject}::${name}`;
  }

  it('is explicitly marked as DRAFT needing teacher review', () => {
    expect(data.status).toMatch(/DRAFT/i);
    expect(data.status).toMatch(/practising teacher/i);
  });

  it('contains Mathematics and Integrated Science with 45–60 concepts each', () => {
    expect(data.subjects).toEqual(['Mathematics', 'Integrated Science']);

    for (const subject of data.subjects) {
      const count = data.concepts.filter((c) => c.subject === subject).length;
      expect(count).toBeGreaterThanOrEqual(45);
      expect(count).toBeLessThanOrEqual(60);
    }
  });

  it('has unique concept names per subject and valid subjects', () => {
    const validSubjects = new Set(data.subjects);
    const seen = new Set();

    for (const c of data.concepts) {
      expect(validSubjects.has(c.subject)).toBe(true);
      expect(typeof c.name).toBe('string');
      expect(c.name.trim().length).toBeGreaterThan(0);

      const key = nodeKey(c.subject, c.name);
      expect(seen.has(key), `Duplicate concept: ${key}`).toBe(false);
      seen.add(key);
    }
  });

  it('every parent name exists in the same subject and parent hierarchy is acyclic', () => {
    const byKey = new Map(data.concepts.map((c) => [nodeKey(c.subject, c.name), c]));

    for (const c of data.concepts) {
      if (c.parent !== null) {
        const parentKey = nodeKey(c.subject, c.parent);
        expect(byKey.has(parentKey), `Missing parent "${c.parent}" for "${c.name}"`).toBe(true);
        expect(c.parent).not.toBe(c.name);
      }

      // Walk up parent chain to guarantee no cycle
      const visited = new Set([nodeKey(c.subject, c.name)]);
      let cur = c;
      while (cur.parent !== null) {
        const nextKey = nodeKey(cur.subject, cur.parent);
        expect(visited.has(nextKey), `Parent cycle at ${nextKey}`).toBe(false);
        visited.add(nextKey);
        cur = byKey.get(nextKey);
      }
    }
  });

  it('every prerequisite exists, no self-prerequisites, includes cross-subject links, and prerequisite graph is acyclic', () => {
    const byKey = new Map(data.concepts.map((c) => [nodeKey(c.subject, c.name), c]));
    const adjacency = new Map();
    let crossSubjectCount = 0;
    let hasChemLinearLink = false;

    for (const c of data.concepts) {
      const fromKey = nodeKey(c.subject, c.name);
      const prereqs = [];

      for (const raw of c.prerequisites || []) {
        const prereqSubject = typeof raw === 'string' ? c.subject : raw.subject;
        const prereqName = typeof raw === 'string' ? raw : raw.name;
        const toKey = nodeKey(prereqSubject, prereqName);

        expect(byKey.has(toKey), `Missing prerequisite "${toKey}" referenced by "${fromKey}"`).toBe(
          true
        );
        expect(toKey, `Self-prerequisite on "${fromKey}"`).not.toBe(fromKey);

        if (prereqSubject !== c.subject) {
          crossSubjectCount += 1;
        }
        if (
          c.subject === 'Integrated Science' &&
          c.name === 'Balancing chemical equations' &&
          prereqSubject === 'Mathematics' &&
          prereqName === 'Solving linear equations'
        ) {
          hasChemLinearLink = true;
        }

        prereqs.push(toKey);
      }

      adjacency.set(fromKey, prereqs);
    }

    expect(crossSubjectCount).toBeGreaterThan(0);
    expect(hasChemLinearLink).toBe(true);

    // Cycle detection via 3-colour DFS (0=unvisited, 1=visiting, 2=done)
    const state = new Map();
    function dfs(key) {
      state.set(key, 1);
      for (const next of adjacency.get(key) || []) {
        const nextState = state.get(next) || 0;
        if (nextState === 1) {
          throw new Error(`Cycle detected in prerequisite graph involving ${key} -> ${next}`);
        }
        if (nextState === 0) {
          dfs(next);
        }
      }
      state.set(key, 2);
    }

    for (const key of adjacency.keys()) {
      if ((state.get(key) || 0) === 0) {
        dfs(key);
      }
    }
  });

  it('every alias is normalised and maps to a subject present in concepts', () => {
    const conceptSubjects = new Set(data.concepts.map((c) => c.subject));
    const seenAliases = new Set();

    for (const entry of data.aliases) {
      expect(entry.alias).toBe(normalizeSubjectAlias(entry.alias));
      expect(entry.alias.length).toBeGreaterThan(0);
      expect(seenAliases.has(entry.alias)).toBe(false);
      seenAliases.add(entry.alias);
      expect(conceptSubjects.has(entry.concept_subject)).toBe(true);
    }
  });

  it('checked-in concepts_seed.sql matches buildConceptSeedSql(data) and contains no hard-coded UUIDs', () => {
    const generated = buildConceptSeedSql(data);
    const checkedIn = fs.readFileSync(DEFAULT_OUTPUT_PATH, 'utf8');

    expect(checkedIn.replace(/\r\n/g, '\n')).toBe(generated.replace(/\r\n/g, '\n'));
    expect(checkedIn).toMatch(/DRAFT/i);
    expect(checkedIn).toContain('BEGIN;');
    expect(checkedIn).toContain('COMMIT;');
    expect(checkedIn).toContain('ON CONFLICT');
    expect(checkedIn).not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
    );
  });

  it('0009_concepts.sql exists, runs in one transaction, grants to service_role only, and enables RLS', () => {
    const migrationSql = fs.readFileSync(
      path.join(REPO_ROOT, 'supabase', 'migrations', '0009_concepts.sql'),
      'utf8'
    );
    expect(migrationSql).toContain('BEGIN;');
    expect(migrationSql).toContain('COMMIT;');
    expect(migrationSql).toContain('ALTER TABLE public.concepts ENABLE ROW LEVEL SECURITY;');
    expect(migrationSql).toContain(
      'ALTER TABLE public.concept_prerequisites ENABLE ROW LEVEL SECURITY;'
    );
    expect(migrationSql).toContain(
      'ALTER TABLE public.subject_aliases ENABLE ROW LEVEL SECURITY;'
    );
    expect(migrationSql).toContain('GRANT ALL ON TABLE public.concepts TO service_role;');
    expect(migrationSql).toContain(
      'GRANT ALL ON TABLE public.concept_prerequisites TO service_role;'
    );
    expect(migrationSql).toContain('GRANT ALL ON TABLE public.subject_aliases TO service_role;');
  });
});

describe('POST /questions concept_id validation, teacher lists, and GET /submissions/results concept_name', () => {
  it('validates concept_id on POST /questions (invalid format, unseeded subject, unknown id, wrong subject, valid) and returns concept_name in teacher lists', async () => {
    const { app, db, tokenFor } = await buildTestApp();
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });

    db.makeSubjectAlias('maths', 'Mathematics');
    db.makeSubjectAlias('science', 'Integrated Science');

    const mathClass = db.makeClass({ teacher_id: teacher.id, school_id: school.id, subject: 'Maths' });
    const historyClass = db.makeClass({ teacher_id: teacher.id, school_id: school.id, subject: 'History' });

    const mathConcept = db.makeConcept({ subject: 'Mathematics', name: 'Adding and subtracting fractions' });
    const sciConcept = db.makeConcept({ subject: 'Integrated Science', name: 'Balancing chemical equations' });

    const basePayload = {
      class_id: mathClass.id,
      topic: 'Fractions',
      type: 'short',
      difficulty: 'easy',
      content: 'What is 1/2 + 1/3?',
      correct_answer: '5/6',
    };

    // 1. Invalid UUID format -> 400
    const badFormat = await request(app)
      .post('/questions')
      .set('Authorization', `Bearer ${tokenFor(teacher)}`)
      .send({ ...basePayload, concept_id: 'not-a-uuid' });
    expect(badFormat.status).toBe(400);

    // 2. An unseeded class subject resolves to its label, so a Mathematics concept is rejected.
    const noList = await request(app)
      .post('/questions')
      .set('Authorization', `Bearer ${tokenFor(teacher)}`)
      .send({ ...basePayload, class_id: historyClass.id, concept_id: mathConcept.id });
    expect(noList.status).toBe(400);
    expect(noList.body.error).toBe('Selected concept does not belong to this class subject.');

    // 3. Unknown concept_id -> 400
    const unknownId = await request(app)
      .post('/questions')
      .set('Authorization', `Bearer ${tokenFor(teacher)}`)
      .send({ ...basePayload, concept_id: '99999999-9999-4999-8999-999999999999' });
    expect(unknownId.status).toBe(400);

    // 4. Concept from wrong subject -> 400
    const wrongSubject = await request(app)
      .post('/questions')
      .set('Authorization', `Bearer ${tokenFor(teacher)}`)
      .send({ ...basePayload, concept_id: sciConcept.id });
    expect(wrongSubject.status).toBe(400);

    // 5. Valid concept_id -> 201 with concept_id and concept_name
    const created = await request(app)
      .post('/questions')
      .set('Authorization', `Bearer ${tokenFor(teacher)}`)
      .send({ ...basePayload, concept_id: mathConcept.id });
    expect(created.status).toBe(201);
    expect(created.body.question.concept_id).toBe(mathConcept.id);
    expect(created.body.question.concept_name).toBe('Adding and subtracting fractions');

    // 6. Teacher question list includes concept_id and concept_name
    const listRes = await request(app)
      .get(`/questions/${mathClass.id}`)
      .set('Authorization', `Bearer ${tokenFor(teacher)}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.questions).toHaveLength(1);
    expect(listRes.body.questions[0].concept_id).toBe(mathConcept.id);
    expect(listRes.body.questions[0].concept_name).toBe('Adding and subtracting fractions');
  });

  it('GET /submissions/results/:quizId includes concept_name (ai_analyses.concept_id -> fallback questions.concept_id -> null) using one batched concepts query', async () => {
    const { app, db, tokenFor } = await buildTestApp();
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id, subject: 'Mathematics' });
    db.enrollStudent(cls.id, student.id);

    const cPrereq = db.makeConcept({ subject: 'Mathematics', name: 'Equivalent fractions and simplifying fractions' });
    const cQuestion = db.makeConcept({ subject: 'Mathematics', name: 'Adding and subtracting fractions' });

    const q1 = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      topic: 'Fractions',
      content: 'Q1',
      concept_id: cQuestion.id,
    });
    const q2 = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      topic: 'Fractions',
      content: 'Q2',
      concept_id: cQuestion.id,
    });
    const q3 = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      topic: 'Fractions',
      content: 'Q3',
      concept_id: null,
    });

    const quiz = db.makeQuiz({
      class_id: cls.id,
      status: 'published',
      question_ids: [q1.id, q2.id, q3.id],
    });

    // Q1: analysis has prerequisite concept_id -> should use analysis concept_name
    const { submission: s1 } = db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: q1.id,
      student_id: student.id,
      mode: 'incorrect',
      analysis: { concept_id: cPrereq.id },
    });
    db.makeAnalysisJob({ submission_id: s1.id, status: 'done' });

    // Q2: analysis has null concept_id -> should fall back to question.concept_id
    const { submission: s2 } = db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: q2.id,
      student_id: student.id,
      mode: 'correct',
      analysis: { concept_id: null },
    });
    db.makeAnalysisJob({ submission_id: s2.id, status: 'done' });

    // Q3: neither has concept_id -> concept_name should be null
    const { submission: s3 } = db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: q3.id,
      student_id: student.id,
      mode: 'correct',
      analysis: { concept_id: null },
    });
    db.makeAnalysisJob({ submission_id: s3.id, status: 'done' });

    db.resetCallCount();
    const res = await request(app)
      .get(`/submissions/results/${quiz.id}`)
      .set('Authorization', `Bearer ${tokenFor(student)}`);

    expect(res.status).toBe(200);
    expect(res.body.results).toHaveLength(3);
    expect(res.body.results[0].concept_name).toBe('Equivalent fractions and simplifying fractions');
    expect(res.body.results[1].concept_name).toBe('Adding and subtracting fractions');
    expect(res.body.results[2].concept_name).toBeNull();

    // Exactly ONE batched query to the concepts table
    const conceptQueries = db.getCallLog().filter((e) => e.table === 'concepts');
    expect(conceptQueries).toHaveLength(1);
  });
});
