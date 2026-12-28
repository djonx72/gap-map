import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { buildTestApp } from './helpers/buildTestApp.js';
import { assignConceptCodes, mapConcept } from '../ai/conceptMapping.js';
import { summarizeFlaggedConcepts } from '../scripts/flaggedConcepts.mjs';
import { createFakeDb } from './helpers/fakeDb.js';

describe('ai/conceptMapping', () => {
  const idA = '11111111-1111-4111-8111-111111111111';
  const idB = '22222222-2222-4222-8222-222222222222';
  const codeToId = new Map([
    ['C1', idA],
    ['C2', idB],
  ]);

  it('maps a valid concept code to its UUID without flagging', () => {
    expect(
      mapConcept({ code: 'C2', suggested: 'Ignored', codeToId, hasList: true })
    ).toEqual({
      concept_id: idB,
      concept_flagged: false,
      suggested_concept: null,
    });
  });

  it('flags an invented concept code not in codeToId', () => {
    expect(
      mapConcept({ code: 'C999', suggested: 'Matrix algebra', codeToId, hasList: true })
    ).toEqual({
      concept_id: null,
      concept_flagged: true,
      suggested_concept: 'Matrix algebra',
    });
  });

  it('flags a null concept code when a list is present and preserves cleaned suggested_concept', () => {
    expect(
      mapConcept({ code: null, suggested: '  Quadratic\tformula\x00  ', codeToId, hasList: true })
    ).toEqual({
      concept_id: null,
      concept_flagged: true,
      suggested_concept: 'Quadratic formula',
    });
  });

  it('keeps a suggested concept label when no curated concept list is present', () => {
    expect(
      mapConcept({ code: 'C1', suggested: 'Anything', codeToId, hasList: false })
    ).toEqual({
      concept_id: null,
      concept_flagged: true,
      suggested_concept: 'Anything',
    });
  });

  it('assignConceptCodes assigns deterministic codes including cross-subject prerequisites', () => {
    const mathId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const sciId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const mathConcept = { id: mathId, subject: 'Mathematics', name: 'Solving linear equations', parent_id: null };
    const sciConcept = { id: sciId, subject: 'Integrated Science', name: 'Balancing chemical equations', parent_id: null };

    const assigned = assignConceptCodes({
      concepts: [sciConcept],
      byId: new Map([
        [sciId, sciConcept],
        [mathId, mathConcept],
      ]),
      prerequisitesById: new Map([[sciId, [mathConcept]]]),
    });

    expect(assigned.hasList).toBe(true);
    expect(assigned.entries).toHaveLength(2);
    expect(assigned.entries[0]).toMatchObject({
      code: 'C1',
      name: 'Balancing chemical equations',
      isCrossSubject: false,
      prereqCodes: ['C2'],
    });
    expect(assigned.entries[1]).toMatchObject({
      code: 'C2',
      name: 'Solving linear equations',
      subject: 'Mathematics',
      isCrossSubject: true,
    });
    expect(assigned.codeToId.get('C2')).toBe(mathId);
  });
});

describe('Concept-aware diagnosis end-to-end (submissionService + analysisWorker + analyseAnswer)', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('stores question.concept_id on locally graded correct MCQ with zero provider calls', async () => {
    const { app, db, tokenFor, aiMock } = await buildTestApp();
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id, subject: 'Maths' });
    db.enrollStudent(cls.id, student.id);

    const concept = db.makeConcept({
      subject: 'Mathematics',
      name: 'Solving linear equations',
      grade_band: 'JHS 1–2',
    });
    const qMcq = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      type: 'mcq',
      topic: 'Algebra',
      options: ['2', '4', '6', '8'],
      correct_answer: '4',
      concept_id: concept.id,
    });
    const quiz = db.makeQuiz({
      class_id: cls.id,
      status: 'published',
      question_ids: [qMcq.id],
    });

    const res = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({
        quiz_id: quiz.id,
        answers: [{ question_id: qMcq.id, answer_content: '4' }],
      });

    expect(res.status).toBe(202);
    expect(res.body.pending).toBe(0);
    expect(aiMock.callCount).toBe(0);

    const analyses = db.getTable('ai_analyses');
    expect(analyses).toHaveLength(1);
    expect(analyses[0].is_correct).toBe(true);
    expect(analyses[0].concept_id).toBe(concept.id);
    expect(analyses[0].concept_flagged).toBe(false);
    expect(analyses[0].suggested_concept).toBeNull();
  });

  it('worker loads concept context once per class per poll cycle, maps valid/invented/null codes, and persists concept fields', async () => {
    const { app, db, tokenFor, aiMock } = await buildTestApp();
    const { createAnalysisWorker } = await import('../workers/analysisWorker.js');

    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id, subject: 'Maths' });
    db.enrollStudent(cls.id, student.id);

    db.makeSubjectAlias('maths', 'Mathematics');
    const cParent = db.makeConcept({ subject: 'Mathematics', name: 'Number', parent_id: null });
    const cEquiv = db.makeConcept({
      subject: 'Mathematics',
      name: 'Equivalent fractions',
      parent_id: cParent.id,
    });
    const cAdd = db.makeConcept({
      subject: 'Mathematics',
      name: 'Adding fractions',
      parent_id: cParent.id,
    });
    db.addConceptPrerequisite(cAdd.id, cEquiv.id);

    const q1 = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      type: 'short',
      topic: 'Fractions',
      content: 'Add 1/2 + 1/3',
      correct_answer: '5/6',
      concept_id: cAdd.id,
    });
    const q2 = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      type: 'short',
      topic: 'Fractions',
      content: 'Add 1/4 + 1/5',
      correct_answer: '9/20',
      concept_id: cAdd.id,
    });
    const q3 = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      type: 'short',
      topic: 'Fractions',
      content: 'Add 2/3 + 1/6',
      correct_answer: '5/6',
      concept_id: cAdd.id,
    });
    const quiz = db.makeQuiz({
      class_id: cls.id,
      status: 'published',
      question_ids: [q1.id, q2.id, q3.id],
    });

    // Queue 3 responses:
    // 1. Valid prerequisite code (Equivalent fractions -> sorted order: C1=Number, C2=Adding fractions, C3=Equivalent fractions)
    // 2. Invented code C99
    // 3. Null code with suggested_concept
    const capturedPrompts = [];
    aiMock.enqueueResponse((_sys, user) => {
      capturedPrompts.push(user);
      return JSON.stringify({
        is_correct: false,
        root_gap: 'Equivalent fractions',
        concept_code: 'C3',
        suggested_concept: null,
        explanation: 'Find a common denominator first.',
        next_step: 'Practise equivalent fractions.',
        teacher_report: 'Student added numerators and denominators directly.',
        confidence_score: 0.9,
      });
    });
    aiMock.enqueueResponse((_sys, user) => {
      capturedPrompts.push(user);
      return JSON.stringify({
        is_correct: false,
        root_gap: 'Unknown',
        concept_code: 'C99',
        suggested_concept: 'Cross multiplication',
        explanation: 'Check your denominators.',
        next_step: 'Review common denominators.',
        teacher_report: 'Student did not find a common denominator.',
        confidence_score: 0.8,
      });
    });
    aiMock.enqueueResponse((_sys, user) => {
      capturedPrompts.push(user);
      return JSON.stringify({
        is_correct: false,
        root_gap: 'Custom gap',
        concept_code: null,
        suggested_concept: 'Fraction sense',
        explanation: 'Check your denominators.',
        next_step: 'Review fraction bars.',
        teacher_report: 'Needs visual fraction support.',
        confidence_score: 0.75,
      });
    });

    const submitRes = await request(app)
      .post('/submissions/quiz')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({
        quiz_id: quiz.id,
        answers: [
          { question_id: q1.id, answer_content: '2/5' },
          { question_id: q2.id, answer_content: '2/9' },
          { question_id: q3.id, answer_content: '3/9' },
        ],
      });
    expect(submitRes.status).toBe(202);

    const worker = createAnalysisWorker({ db: db.client, concurrency: 3 });
    db.resetCallCount();
    const poll = await worker.pollOnce();
    expect(poll.done).toBe(3);

    // Concept context was loaded only once for the class (1 alias lookup + 1 concepts + 1 prereqs)
    const conceptQueries = db
      .getCallLog()
      .filter((e) => ['subject_aliases', 'concepts', 'concept_prerequisites'].includes(e.table));
    expect(conceptQueries).toHaveLength(3);

    // Every prompt had <concepts> and <question_concept>, and zero UUIDs
    const uuidRe = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
    expect(capturedPrompts).toHaveLength(3);
    for (const prompt of capturedPrompts) {
      expect(prompt).toContain('<concepts>');
      expect(prompt).toContain('<question_concept>');
      expect(prompt).not.toMatch(uuidRe);
    }

    const subs = db.getTable('submissions');
    const subByQ = new Map(subs.map((s) => [s.question_id, s]));
    const analyses = db.getTable('ai_analyses');
    const analysisBySub = new Map(analyses.map((a) => [a.submission_id, a]));

    // 1. Valid code C3 -> cEquiv.id, not flagged
    const a1 = analysisBySub.get(subByQ.get(q1.id).id);
    expect(a1.concept_id).toBe(cEquiv.id);
    expect(a1.concept_flagged).toBe(false);
    expect(a1.suggested_concept).toBeNull();

    // 2. Invented code C99 -> null, flagged
    const a2 = analysisBySub.get(subByQ.get(q2.id).id);
    expect(a2.concept_id).toBeNull();
    expect(a2.concept_flagged).toBe(true);
    expect(a2.suggested_concept).toBe('Cross multiplication');

    // 3. Null code with list -> null, flagged, suggested_concept saved
    const a3 = analysisBySub.get(subByQ.get(q3.id).id);
    expect(a3.concept_id).toBeNull();
    expect(a3.concept_flagged).toBe(true);
    expect(a3.suggested_concept).toBe('Fraction sense');
  });

  it('worker requests no concept and sets concept_flagged: false for an unknown subject', async () => {
    const { app, db, tokenFor, aiMock } = await buildTestApp();
    const { createAnalysisWorker } = await import('../workers/analysisWorker.js');

    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({
      teacher_id: teacher.id,
      school_id: school.id,
      subject: 'Social Studies',
    });
    db.enrollStudent(cls.id, student.id);

    const q = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      type: 'short',
      topic: 'Civics',
      content: 'Name the capital of Ghana.',
      correct_answer: 'Accra',
    });
    const quiz = db.makeQuiz({ class_id: cls.id, status: 'published', question_ids: [q.id] });

    let capturedSystem = '';
    let capturedUser = '';
    aiMock.setResponse((sys, user) => {
      capturedSystem = sys;
      capturedUser = user;
      return JSON.stringify({
        is_correct: false,
        root_gap: 'Geography of Ghana',
        explanation: 'The capital of Ghana is Accra.',
        next_step: 'Review the regions and capitals of Ghana.',
        teacher_report: 'Student confused Kumasi with Accra.',
        confidence_score: 0.95,
      });
    });

    await request(app)
      .post('/submissions/quiz')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({ quiz_id: quiz.id, answers: [{ question_id: q.id, answer_content: 'Kumasi' }] });

    const worker = createAnalysisWorker({ db: db.client });
    const poll = await worker.pollOnce();
    expect(poll.done).toBe(1);

    expect(capturedSystem).not.toContain('"concept_code"');
    expect(capturedUser).not.toContain('<concepts>');

    const analyses = db.getTable('ai_analyses');
    expect(analyses).toHaveLength(1);
    expect(analyses[0].concept_id).toBeNull();
    expect(analyses[0].concept_flagged).toBe(false);
    expect(analyses[0].suggested_concept).toBeNull();
  });

  it('wrong MCQ whose AI call fails stores question.concept_id (or null) and is not flagged', async () => {
    const { app, db, tokenFor, aiMock } = await buildTestApp();
    const { createAnalysisWorker } = await import('../workers/analysisWorker.js');

    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const student = db.makeStudent({ school_id: school.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id, subject: 'Mathematics' });
    db.enrollStudent(cls.id, student.id);

    const concept = db.makeConcept({ subject: 'Mathematics', name: 'Solving linear equations' });
    const q = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      type: 'mcq',
      options: ['2', '4', '6', '8'],
      correct_answer: '4',
      concept_id: concept.id,
    });
    const quiz = db.makeQuiz({ class_id: cls.id, status: 'published', question_ids: [q.id] });

    aiMock.setError(new Error('AI service error (status 503)'));

    await request(app)
      .post('/submissions/quiz')
      .set('Authorization', `Bearer ${tokenFor(student)}`)
      .send({ quiz_id: quiz.id, answers: [{ question_id: q.id, answer_content: '6' }] });

    const worker = createAnalysisWorker({ db: db.client });
    const poll = await worker.pollOnce();
    expect(poll.done).toBe(1);

    const analyses = db.getTable('ai_analyses');
    expect(analyses).toHaveLength(1);
    expect(analyses[0].is_correct).toBe(false);
    expect(analyses[0].concept_id).toBe(concept.id);
    expect(analyses[0].concept_flagged).toBe(false);
    expect(analyses[0].suggested_concept).toBeNull();
  });
});

describe('scripts/flaggedConcepts.mjs', () => {
  it('summarises the most common suggested_concept values per subject without reading answer_content', async () => {
    const db = createFakeDb();
    const school = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const s1 = db.makeStudent({ school_id: school.id });
    const s2 = db.makeStudent({ school_id: school.id });
    const s3 = db.makeStudent({ school_id: school.id });
    const mathCls = db.makeClass({ teacher_id: teacher.id, school_id: school.id, subject: 'Mathematics' });
    const sciCls = db.makeClass({ teacher_id: teacher.id, school_id: school.id, subject: 'Integrated Science' });

    const mq = db.makeQuestion({ class_id: mathCls.id, teacher_id: teacher.id });
    const sq = db.makeQuestion({ class_id: sciCls.id, teacher_id: teacher.id });
    const mQuiz = db.makeQuiz({ class_id: mathCls.id, status: 'published', question_ids: [mq.id] });
    const sQuiz = db.makeQuiz({ class_id: sciCls.id, status: 'published', question_ids: [sq.id] });

    db.makeSubmissionWithAnalysis({
      quiz_id: mQuiz.id,
      question_id: mq.id,
      student_id: s1.id,
      mode: 'incorrect',
      analysis: { concept_flagged: true, suggested_concept: 'Quadratic equations' },
    });
    db.makeSubmissionWithAnalysis({
      quiz_id: mQuiz.id,
      question_id: mq.id,
      student_id: s2.id,
      mode: 'incorrect',
      analysis: { concept_flagged: true, suggested_concept: 'Quadratic equations' },
    });
    db.makeSubmissionWithAnalysis({
      quiz_id: mQuiz.id,
      question_id: mq.id,
      student_id: s3.id,
      mode: 'incorrect',
      analysis: { concept_flagged: true, suggested_concept: 'Surds' },
    });
    db.makeSubmissionWithAnalysis({
      quiz_id: sQuiz.id,
      question_id: sq.id,
      student_id: s1.id,
      mode: 'incorrect',
      analysis: { concept_flagged: true, suggested_concept: 'Organic chemistry' },
    });
    // Non-flagged analysis should be excluded
    db.makeSubmissionWithAnalysis({
      quiz_id: sQuiz.id,
      question_id: sq.id,
      student_id: s2.id,
      mode: 'incorrect',
      analysis: { concept_flagged: false, suggested_concept: 'Should not be counted' },
    });

    const logger = { log: vi.fn() };
    const summary = await summarizeFlaggedConcepts({ db: db.client, logger });

    expect(summary.totalFlagged).toBe(4);
    expect(summary.bySubject).toEqual({
      'Integrated Science': [{ suggested_concept: 'Organic chemistry', count: 1 }],
      Mathematics: [
        { suggested_concept: 'Quadratic equations', count: 2 },
        { suggested_concept: 'Surds', count: 1 },
      ],
    });
  });
});
