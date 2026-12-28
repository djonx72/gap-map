import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { buildTestApp } from './helpers/buildTestApp.js';

describe('teacher concept suggestion review', () => {
  async function setup() {
    const { app, db, tokenFor } = await buildTestApp();
    const school = db.makeSchool();
    const otherSchool = db.makeSchool();
    const teacher = db.makeTeacher({ school_id: school.id });
    const otherTeacher = db.makeTeacher({ school_id: school.id });
    const outsideTeacher = db.makeTeacher({ school_id: otherSchool.id });
    const student = db.makeStudent({ school_id: school.id, full_name: 'Private Student Name' });
    const cls = db.makeClass({ teacher_id: teacher.id, school_id: school.id, subject: 'Mathematics', class_level: 'jhs_2' });
    const question = db.makeQuestion({
      class_id: cls.id,
      teacher_id: teacher.id,
      topic: 'Fractions',
      content: 'Add one third and one sixth.',
    });
    const { analysis } = db.makeSubmissionWithAnalysis({
      question_id: question.id,
      student_id: student.id,
      mode: 'incorrect',
      analysis: { concept_flagged: true, suggested_concept: 'Equivalent fractions' },
    });
    return { app, db, school, otherSchool, teacher, otherTeacher, outsideTeacher, student, cls, question, analysis, tokenFor };
  }

  it('groups suggestions case-insensitively and returns question examples without student names', async () => {
    const ctx = await setup();
    const q2 = ctx.db.makeQuestion({
      class_id: ctx.cls.id,
      teacher_id: ctx.teacher.id,
      topic: 'Fractions practice',
      content: 'Which fractions are equivalent?',
    });
    ctx.db.makeSubmissionWithAnalysis({
      question_id: q2.id,
      student_id: ctx.student.id,
      mode: 'incorrect',
      analysis: { concept_flagged: true, suggested_concept: ' EQUIVALENT   FRACTIONS ' },
    });

    const res = await request(ctx.app)
      .get(`/classes/${ctx.cls.id}/concept-suggestions`)
      .set('Authorization', `Bearer ${ctx.tokenFor(ctx.teacher)}`);

    expect(res.status).toBe(200);
    expect(res.body.suggestions).toHaveLength(1);
    expect(res.body.suggestions[0]).toMatchObject({
      suggested_concept: 'Equivalent fractions',
      count: 2,
    });
    expect(res.body.suggestions[0].examples).toHaveLength(2);
    expect(JSON.stringify(res.body)).not.toContain('Private Student Name');
    expect(JSON.stringify(res.body)).not.toContain(ctx.student.id);
  });

  it('approves a suggestion, assigns matching analyses, and tags questions only when requested', async () => {
    const ctx = await setup();
    const res = await request(ctx.app)
      .post(`/classes/${ctx.cls.id}/concept-suggestions/review`)
      .set('Authorization', `Bearer ${ctx.tokenFor(ctx.teacher)}`)
      .send({ suggestion: 'equivalent fractions', action: 'approve', name: 'Equivalent Fractions', tag_questions: true });

    expect(res.status).toBe(200);
    const concept = ctx.db.getTable('concepts').find((row) => row.id === res.body.concept.id);
    expect(concept).toMatchObject({
      subject: 'Mathematics',
      school_id: ctx.school.id,
      class_levels: ['jhs_2'],
    });
    expect(ctx.db.getTable('ai_analyses').find((row) => row.id === ctx.analysis.id)).toMatchObject({
      concept_id: concept.id,
      concept_flagged: false,
      suggested_concept: null,
    });
    expect(ctx.db.getTable('questions').find((row) => row.id === ctx.question.id).concept_id).toBe(concept.id);
  });

  it('merges into a compatible concept and refuses cross-school targets', async () => {
    const ctx = await setup();
    const localConcept = ctx.db.makeConcept({ subject: 'Mathematics', name: 'Equivalent fractions', class_levels: ['jhs_2'] });
    const foreignConcept = ctx.db.makeConcept({
      subject: 'Mathematics',
      name: 'Foreign fractions',
      school_id: ctx.otherSchool.id,
      class_levels: ['jhs_2'],
    });
    const auth = `Bearer ${ctx.tokenFor(ctx.teacher)}`;

    const refused = await request(ctx.app)
      .post(`/classes/${ctx.cls.id}/concept-suggestions/review`)
      .set('Authorization', auth)
      .send({ suggestion: 'Equivalent fractions', action: 'merge', concept_id: foreignConcept.id });
    expect(refused.status).toBe(400);

    const merged = await request(ctx.app)
      .post(`/classes/${ctx.cls.id}/concept-suggestions/review`)
      .set('Authorization', auth)
      .send({ suggestion: 'Equivalent fractions', action: 'merge', concept_id: localConcept.id });
    expect(merged.status).toBe(200);
    expect(ctx.db.getTable('ai_analyses').find((row) => row.id === ctx.analysis.id).concept_id).toBe(localConcept.id);
    expect(ctx.db.getTable('questions').find((row) => row.id === ctx.question.id).concept_id).toBeNull();
  });

  it('keeps dismissed labels dismissed and refuses another teacher or school', async () => {
    const ctx = await setup();
    const classUrl = `/classes/${ctx.cls.id}/concept-suggestions`;
    expect((await request(ctx.app).get(classUrl).set('Authorization', `Bearer ${ctx.tokenFor(ctx.otherTeacher)}`)).status).toBe(404);
    expect((await request(ctx.app).get(classUrl).set('Authorization', `Bearer ${ctx.tokenFor(ctx.outsideTeacher)}`)).status).toBe(404);

    const dismiss = await request(ctx.app)
      .post(`/classes/${ctx.cls.id}/concept-suggestions/review`)
      .set('Authorization', `Bearer ${ctx.tokenFor(ctx.teacher)}`)
      .send({ suggestion: 'Equivalent fractions', action: 'dismiss' });
    expect(dismiss.status).toBe(200);

    const q2 = ctx.db.makeQuestion({ class_id: ctx.cls.id, teacher_id: ctx.teacher.id, topic: 'Review', content: 'Explain equivalents.' });
    ctx.db.makeSubmissionWithAnalysis({
      question_id: q2.id,
      student_id: ctx.student.id,
      mode: 'incorrect',
      analysis: { concept_flagged: true, suggested_concept: 'EQUIVALENT FRACTIONS' },
    });
    const listed = await request(ctx.app).get(classUrl).set('Authorization', `Bearer ${ctx.tokenFor(ctx.teacher)}`);
    expect(listed.status).toBe(200);
    expect(listed.body.suggestions).toEqual([]);

    const reopen = await request(ctx.app)
      .post(`/classes/${ctx.cls.id}/concept-suggestions/review`)
      .set('Authorization', `Bearer ${ctx.tokenFor(ctx.teacher)}`)
      .send({ suggestion: 'Equivalent fractions', action: 'approve' });
    expect(reopen.status).toBe(409);
  });
});
