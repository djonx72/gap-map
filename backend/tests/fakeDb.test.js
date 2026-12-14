import { describe, it, expect, beforeEach } from 'vitest';
import { createFakeDb } from './helpers/fakeDb.js';

describe('fakeDb', () => {
  let db;

  beforeEach(() => {
    db = createFakeDb();
  });

  it('blocks outbound network calls via global fetch stub', () => {
    expect(() => globalThis.fetch('https://example.com')).toThrow(
      'Network call attempted in a test'
    );
  });

  it('honours select() column projection exactly', async () => {
    const school = db.makeSchool({ school_name: 'Accra High', school_code: 'ACC-1' });
    const teacher = db.makeTeacher({ school_id: school.id });
    const cls = db.makeClass({
      teacher_id: teacher.id,
      school_id: school.id,
      name: 'JHS 2A',
      subject: 'Maths',
      class_code: 'ABC234',
    });

    const { data, error } = await db.client
      .from('classes')
      .select('id, name, subject')
      .eq('id', cls.id)
      .single();

    expect(error).toBeNull();
    expect(Object.keys(data).sort()).toEqual(['id', 'name', 'subject']);
    expect(data).not.toHaveProperty('class_code');
    expect(data).not.toHaveProperty('teacher_id');
  });

  it('throws when selecting an unknown column', () => {
    expect(() =>
      db.client.from('classes').select('id, does_not_exist')
    ).toThrow(/does not exist/i);
  });

  it('throws when filtering or ordering by an unknown column', () => {
    expect(() =>
      db.client.from('classes').select('id').eq('bogus_col', 'x')
    ).toThrow(/does not exist/i);

    expect(() =>
      db.client.from('classes').select('id').in('bogus_col', ['x'])
    ).toThrow(/does not exist/i);

    expect(() =>
      db.client.from('classes').select('id').order('bogus_col', { ascending: true })
    ).toThrow(/does not exist/i);
  });

  it('single() returns PGRST116 for 0 rows and for >1 rows', async () => {
    const zero = await db.client
      .from('schools')
      .select('id')
      .eq('school_code', 'MISSING')
      .single();

    expect(zero.data).toBeNull();
    expect(zero.error?.code).toBe('PGRST116');

    db.makeSchool({ school_code: 'S-1', is_active: true });
    db.makeSchool({ school_code: 'S-2', is_active: true });

    const multi = await db.client
      .from('schools')
      .select('id')
      .eq('is_active', true)
      .single();

    expect(multi.data).toBeNull();
    expect(multi.error?.code).toBe('PGRST116');
  });

  it('maybeSingle() returns data:null with no error for 0 rows and PGRST116 for >1 rows', async () => {
    const zero = await db.client
      .from('schools')
      .select('id')
      .eq('school_code', 'MISSING')
      .maybeSingle();

    expect(zero).toEqual({ data: null, error: null });

    db.makeSchool({ school_code: 'S-1', is_active: true });
    db.makeSchool({ school_code: 'S-2', is_active: true });

    const multi = await db.client
      .from('schools')
      .select('id')
      .eq('is_active', true)
      .maybeSingle();

    expect(multi.data).toBeNull();
    expect(multi.error?.code).toBe('PGRST116');
  });

  it('enforces unique constraints with error code 23505 across all tables', async () => {
    // schools.school_code
    const s1 = db.makeSchool({ school_code: 'DUP-1' });
    const dupSchool = await db.client
      .from('schools')
      .insert([{ school_name: 'Other', school_code: 'DUP-1' }]);
    expect(dupSchool.error?.code).toBe('23505');

    // classes.class_code
    const teacher = db.makeTeacher({ school_id: s1.id });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: s1.id, class_code: 'XYZ789' });
    const dupClass = await db.client
      .from('classes')
      .insert([{ name: 'Other', subject: 'Science', teacher_id: teacher.id, school_id: s1.id, class_code: 'XYZ789' }]);
    expect(dupClass.error?.code).toBe('23505');

    // class_enrollments(class_id, student_id)
    const student = db.makeStudent({ school_id: s1.id });
    db.enrollStudent(cls.id, student.id);
    const dupEnroll = await db.client
      .from('class_enrollments')
      .insert([{ class_id: cls.id, student_id: student.id }]);
    expect(dupEnroll.error?.code).toBe('23505');

    // quiz_questions(quiz_id, question_id)
    const q = db.makeQuestion({ class_id: cls.id, teacher_id: teacher.id });
    const quiz = db.makeQuiz({ class_id: cls.id, status: 'published', question_ids: [q.id] });
    const dupQq = await db.client
      .from('quiz_questions')
      .insert([{ quiz_id: quiz.id, question_id: q.id, position: 2 }]);
    expect(dupQq.error?.code).toBe('23505');

    // submissions(student_id, quiz_id, question_id)
    const { submission } = db.makeSubmissionWithAnalysis({
      quiz_id: quiz.id,
      question_id: q.id,
      student_id: student.id,
    });
    const dupSub = await db.client
      .from('submissions')
      .insert([{ quiz_id: quiz.id, question_id: q.id, student_id: student.id, answer_content: '4' }]);
    expect(dupSub.error?.code).toBe('23505');

    // Same student + same question in a DIFFERENT quiz is allowed
    const quiz2 = db.makeQuiz({ class_id: cls.id, title: 'Quiz 2', status: 'published', question_ids: [q.id] });
    const secondQuizSub = await db.client
      .from('submissions')
      .insert([{ quiz_id: quiz2.id, question_id: q.id, student_id: student.id, answer_content: '4' }]);
    expect(secondQuizSub.error).toBeNull();

    // ai_analyses(submission_id)
    const dupAnalysis = await db.client
      .from('ai_analyses')
      .insert([{ submission_id: submission.id, is_correct: true }]);
    expect(dupAnalysis.error?.code).toBe('23505');

    // student_profiles(student_id, subject, topic)
    await db.client
      .from('student_profiles')
      .insert([{ student_id: student.id, subject: 'Math', topic: 'Fractions' }]);
    const dupSp = await db.client
      .from('student_profiles')
      .insert([{ student_id: student.id, subject: 'Math', topic: 'Fractions' }]);
    expect(dupSp.error?.code).toBe('23505');

    // concepts(subject, name)
    const c1 = db.makeConcept({ subject: 'Mathematics', name: 'Fractions' });
    const c2 = db.makeConcept({ subject: 'Mathematics', name: 'Ratios' });
    const dupConcept = await db.client
      .from('concepts')
      .insert([{ subject: 'Mathematics', name: 'Fractions' }]);
    expect(dupConcept.error?.code).toBe('23505');

    // concept_prerequisites(concept_id, prerequisite_id)
    db.addConceptPrerequisite(c2.id, c1.id);
    const dupPrereq = await db.client
      .from('concept_prerequisites')
      .insert([{ concept_id: c2.id, prerequisite_id: c1.id }]);
    expect(dupPrereq.error?.code).toBe('23505');

    // subject_aliases(alias)
    db.makeSubjectAlias('maths', 'Mathematics');
    const dupAlias = await db.client
      .from('subject_aliases')
      .insert([{ alias: 'maths', concept_subject: 'Mathematics' }]);
    expect(dupAlias.error?.code).toBe('23505');
  });

  it('throws a clear error when an unsupported operator is called', () => {
    expect(() => db.client.from('schools').select('id').neq('school_code', 'X')).toThrow(
      /Unsupported operator/i
    );
    expect(() => db.client.from('schools').select('id').ilike('school_name', '%accra%')).toThrow(
      /Unsupported operator/i
    );
    expect(() => db.client.from('schools').select('id').or('is_active.eq.true')).toThrow(
      /Unsupported operator/i
    );
  });

  it('supports order(), range(), limit(), and in() with PostgREST semantics', async () => {
    const s = db.makeSchool();
    const t = db.makeTeacher({ school_id: s.id });
    const c1 = db.makeClass({ teacher_id: t.id, school_id: s.id, name: 'Alpha' });
    const c2 = db.makeClass({ teacher_id: t.id, school_id: s.id, name: 'Beta' });
    const c3 = db.makeClass({ teacher_id: t.id, school_id: s.id, name: 'Gamma' });

    const ordered = await db.client
      .from('classes')
      .select('id, name')
      .in('id', [c1.id, c2.id, c3.id])
      .order('name', { ascending: false })
      .range(0, 1);

    expect(ordered.error).toBeNull();
    expect(ordered.data.map((r) => r.name)).toEqual(['Gamma', 'Beta']);

    const limited = await db.client
      .from('classes')
      .select('name')
      .order('name', { ascending: true })
      .limit(1);

    expect(limited.data.map((r) => r.name)).toEqual(['Alpha']);
  });

  it('supports is() for null and boolean filters (including class_summaries)', async () => {
    const s = db.makeSchool();
    const t = db.makeTeacher({ school_id: s.id });
    const cls = db.makeClass({ teacher_id: t.id, school_id: s.id });
    const quiz = db.makeQuiz({ class_id: cls.id, status: 'published' });

    await db.client.from('class_summaries').insert([
      {
        class_id: cls.id,
        quiz_id: null,
        group_by: 'topic',
        content: { headline: 'All quizzes' },
        status: 'ready',
        source_analysed_count: 10,
      },
      {
        class_id: cls.id,
        quiz_id: quiz.id,
        group_by: 'topic',
        content: { headline: 'Single quiz' },
        status: 'fallback',
        source_analysed_count: 5,
      },
    ]);

    const nullQuizRes = await db.client
      .from('class_summaries')
      .select('id, quiz_id, content')
      .eq('class_id', cls.id)
      .is('quiz_id', null);

    expect(nullQuizRes.error).toBeNull();
    expect(nullQuizRes.data).toHaveLength(1);
    expect(nullQuizRes.data[0].quiz_id).toBeNull();
    expect(nullQuizRes.data[0].content).toEqual({ headline: 'All quizzes' });

    const activeSchools = await db.client
      .from('schools')
      .select('id')
      .is('is_active', true);
    expect(activeSchools.error).toBeNull();
    expect(activeSchools.data.some((row) => row.id === s.id)).toBe(true);

    expect(() =>
      db.client.from('class_summaries').select('id').is('quiz_id', 'not-null-or-bool')
    ).toThrow(/only supports null, true, or false/i);

    // deleted_at defaults to null on classes, questions, quizzes and filters cleanly with .is('deleted_at', null)
    const deletedCls = db.makeClass({
      teacher_id: t.id,
      school_id: s.id,
      deleted_at: '2026-06-01T00:00:00Z',
    });
    const activeClasses = await db.client
      .from('classes')
      .select('id')
      .eq('teacher_id', t.id)
      .is('deleted_at', null);
    expect(activeClasses.data.map((r) => r.id)).toEqual([cls.id]);
    expect(activeClasses.data.map((r) => r.id)).not.toContain(deletedCls.id);
  });

  it('updates composite-key tables without an id column (e.g. quiz_questions) accurately', async () => {
    const s = db.makeSchool();
    const t = db.makeTeacher({ school_id: s.id });
    const cls = db.makeClass({ teacher_id: t.id, school_id: s.id });
    const q1 = db.makeQuestion({ class_id: cls.id, teacher_id: t.id });
    const q2 = db.makeQuestion({ class_id: cls.id, teacher_id: t.id });
    const quiz = db.makeQuiz({ class_id: cls.id, status: 'draft', question_ids: [q1.id, q2.id] });

    const { error } = await db.client
      .from('quiz_questions')
      .update({ position: 5 })
      .eq('quiz_id', quiz.id)
      .eq('question_id', q2.id);
    expect(error).toBeNull();

    const { data: rows } = await db.client
      .from('quiz_questions')
      .select('question_id, position')
      .eq('quiz_id', quiz.id)
      .order('position', { ascending: true });
    expect(rows).toEqual([
      { question_id: q1.id, position: 1 },
      { question_id: q2.id, position: 5 },
    ]);
  });
});
