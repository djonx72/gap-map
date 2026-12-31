/**
 * DEVELOPMENT-ONLY Phase 2 evidence for the [Demo] JHS 2 Mathematics class.
 * Dry-run unless --confirm is supplied. Run --cleanup --confirm to remove it.
 */
import { requireSafeRun } from './_guard.js';

const CLASS_NAME = '[Demo] JHS 2 Mathematics';
const DOMAIN = '@seed.gapmap.test';
const cli = new Set(process.argv.slice(2));
const cleanup = cli.has('--cleanup');
const { host } = requireSafeRun({
  scriptName: 'seedPhase2Demo.js',
  summary: cleanup
    ? `Removes Phase 2 demo evidence for ${CLASS_NAME} and its @seed.gapmap.test students.`
    : `Adds retake, diagnostic, practice, verified item, and timeline evidence to ${CLASS_NAME}.`,
});
if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('ERROR: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in backend/.env.');
  process.exit(1);
}
const { default: db } = await import('../lib/supabaseAdmin.js');

const STUDENTS = [
  { slug: 'amara', label: 'Amara', kind: 'single' },
  { slug: 'david', label: 'David', kind: 'single' },
  { slug: 'chidinma', label: 'Chidinma', kind: 'close' },
  { slug: 'kwame', label: 'Kwame', kind: 'close' },
  { slug: 'fatima', label: 'Fatima', kind: 'close' },
  { slug: 'tunde', label: 'Tunde', kind: 'small' },
  { slug: 'nia', label: 'Nia', kind: 'down' },
];
const fail = (where, error) => { if (error) throw new Error(`${where}: ${error.message || error}`); };
async function one(query, where) { const { data, error } = await query; fail(where, error); return data; }
async function rows(query, where) { const data = await one(query, where); return data || []; }
function atWeeksAgo(weeks, minute = 0) {
  return new Date(Date.now() - weeks * 7 * 86400000 + minute * 60000).toISOString();
}

async function loadFixture() {
  const classes = await rows(db.from('classes').select('id,name,class_code,subject').eq('name', CLASS_NAME).is('deleted_at', null), 'Find demo class');
  if (classes.length !== 1) throw new Error(`Required Phase 1 demo class ${CLASS_NAME} was not found uniquely. Run seedInsightsTestData.js for this class first.`);
  const klass = classes[0];
  const emails = STUDENTS.map(s => `seed.${String(klass.class_code).toLowerCase()}.${s.slug}${DOMAIN}`);
  const enrolled = await rows(db.from('class_enrollments').select('student_id').eq('class_id', klass.id), 'Find class enrollments');
  const ids = new Set(enrolled.map(x => x.student_id));
  const { data: authData, error: authError } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
  fail('List seeded auth users', authError);
  const authUsers = [];
  for (const email of emails) {
    const user = (authData?.users || []).find(u => u.email?.toLowerCase() === email.toLowerCase());
    if (user && ids.has(user.id)) authUsers.push({ id: user.id, email });
  }
  if (authUsers.length !== STUDENTS.length) throw new Error(`Required Phase 1 seeded students are missing (${authUsers.length}/${STUDENTS.length} enrolled seed users found). Run seedInsightsTestData.js first.`);
  const studentBySlug = new Map(STUDENTS.map(s => [s.slug, { ...s, id: authUsers.find(u => u.email.includes(`.${s.slug}${DOMAIN}`)).id }]));
  const quizzes = await rows(db.from('quizzes').select('id,title,status').eq('class_id', klass.id).is('deleted_at', null).order('created_at'), 'Find demo quiz');
  if (!quizzes.length) throw new Error('The Phase 1 demo class has no quiz. Seed its class questions and quiz first.');
  const quiz = quizzes.find(q => q.title === 'Quiz 1') || quizzes[0];
  const links = await rows(db.from('quiz_questions').select('question_id,position').eq('quiz_id', quiz.id).order('position'), 'Load quiz questions');
  const questions = await rows(db.from('questions').select('id,topic,content,correct_answer,options,concept_id').in('id', links.map(x => x.question_id)), 'Load question concepts');
  const questionById = new Map(questions.map(q => [q.id, q]));
  const orderedQuestions = links.map(x => questionById.get(x.question_id)).filter(Boolean);
  if (!orderedQuestions.length || orderedQuestions.some(q => !q.concept_id)) throw new Error('Demo quiz questions must exist and have concept_id values before Phase 2 evidence can be seeded.');
  return { klass, quiz, studentBySlug, questions: orderedQuestions };
}

async function cleanupFixture(fixture) {
  const studentIds = [...fixture.studentBySlug.values()].map(s => s.id);
  // Child rows are explicitly removed first so cleanup remains safe even where FK cascades differ.
  const sessions = await rows(db.from('diagnostic_sessions').select('id').in('student_id', studentIds).eq('quiz_id', fixture.quiz.id), 'Find diagnostic sessions for cleanup');
  const diagIds = sessions.map(s => s.id);
  if (diagIds.length) fail('Delete diagnostic steps', (await db.from('diagnostic_steps').delete().in('session_id', diagIds)).error);
  fail('Delete diagnostic sessions', (await db.from('diagnostic_sessions').delete().in('student_id', studentIds).eq('quiz_id', fixture.quiz.id)).error);
  const practice = await rows(db.from('practice_sessions').select('id').in('student_id', studentIds), 'Find practice sessions for cleanup');
  const practiceIds = practice.map(s => s.id);
  if (practiceIds.length) fail('Delete practice answers', (await db.from('practice_answers').delete().in('session_id', practiceIds)).error);
  if (practiceIds.length) fail('Delete practice sessions', (await db.from('practice_sessions').delete().in('id', practiceIds)).error);
  const submissions = await rows(db.from('submissions').select('id').in('student_id', studentIds).eq('quiz_id', fixture.quiz.id).gt('attempt_number', 1), 'Find retake submissions for cleanup');
  const subIds = submissions.map(s => s.id);
  if (subIds.length) fail('Delete retake analyses', (await db.from('ai_analyses').delete().in('submission_id', subIds)).error);
  if (subIds.length) fail('Delete retake jobs', (await db.from('analysis_jobs').delete().in('submission_id', subIds)).error);
  if (subIds.length) fail('Delete retake submissions', (await db.from('submissions').delete().in('id', subIds)).error);
  const seedItems = await rows(db.from('concept_items').select('id').eq('source', 'seed').ilike('content', '[Phase2 Demo]%').in('concept_id', fixture.questions.map(q => q.concept_id)), 'Find seeded concept items');
  if (seedItems.length) fail('Delete seeded concept items', (await db.from('concept_items').delete().in('id', seedItems.map(x => x.id))).error);
  // Remove only the timeline fixture by its distinctive title.
  fail('Delete closed timeline quiz', (await db.from('quizzes').delete().eq('class_id', fixture.klass.id).eq('title', '[Demo] Retake timeline (seed)')).error);
  fail('Restore demo quiz settings', (await db.from('quizzes').update({ max_attempts: 1, show_correct_after: 'closed' }).eq('id', fixture.quiz.id)).error);
  console.log('Cleanup removed retakes, their analyses/jobs, diagnostic and practice evidence, source=seed items, and the closed timeline quiz.');
}

async function seed(fixture) {
  const { klass, quiz, questions, studentBySlug } = fixture;
  const baseline = await rows(db.from('submissions').select('student_id,question_id,attempt_number').eq('quiz_id', quiz.id).eq('attempt_number', 1).in('student_id', [...studentBySlug.values()].map(s => s.id)), 'Verify Phase 1 attempts');
  const baselineStudents = new Set(baseline.map(x => x.student_id));
  for (const s of STUDENTS) if (!baselineStudents.has(studentBySlug.get(s.slug).id)) throw new Error(`Phase 1 attempt 1 is missing for ${s.label}. Re-run the Phase 1 seed first.`);
  const prereqs = await rows(db.from('concept_prerequisites').select('concept_id,prerequisite_id').in('concept_id', questions.map(q => q.concept_id)), 'Load prerequisite links');
  const shared = prereqs.map(p => p.prerequisite_id).find(id => questions.some(q => q.concept_id === id)) || prereqs[0]?.prerequisite_id || questions[0].concept_id;
  const concepts = await rows(db.from('concepts').select('id,name').in('id', [...new Set([...questions.map(q => q.concept_id), shared])]), 'Load demo concepts');
  const conceptName = id => concepts.find(c => c.id === id)?.name || id;
  const already = await rows(db.from('submissions').select('id').eq('quiz_id', quiz.id).in('student_id', [...studentBySlug.values()].map(s => s.id)).gt('attempt_number', 1), 'Check existing retakes');
  if (already.length) throw new Error('Phase 2 retake evidence already exists. Run --cleanup --confirm before reseeding.');

  fail('Enable three quiz attempts', (await db.from('quizzes').update({ max_attempts: 3, show_correct_after: 'submitted' }).eq('id', quiz.id)).error);
  // Existing seeded questions represent the quiz concepts. Evidence is synthetic and deterministic; no AI is called.
  const outcome = {
    chidinma: [false, true], kwame: [false, true], fatima: [false, true],
    tunde: [false, false], nia: [true, false],
  };
  let submissionCount = 0;
  for (const spec of STUDENTS.filter(s => s.kind !== 'single')) {
    const student = studentBySlug.get(spec.slug);
    for (const attempt of [2, 3]) for (let qi = 0; qi < questions.length; qi += 1) {
      const q = questions[qi];
      const wave = attempt - 2;
      const correct = spec.kind === 'close' ? (wave === 1 || qi % 4 === 3)
        : spec.kind === 'small' ? (wave === 1 ? qi % 2 === 0 : qi % 3 === 0)
          : (wave === 0 ? qi % 2 === 0 : qi % 4 === 0);
      const submittedAt = atWeeksAgo(6 - wave * 5, qi + (STUDENTS.indexOf(spec) * 10));
      const { data: sub, error: subErr } = await db.from('submissions').insert({
        quiz_id: quiz.id, question_id: q.id, student_id: student.id, attempt_number: attempt,
        answer_content: correct ? q.correct_answer : `Seed response: misconception about ${q.topic}`,
        submitted_at: submittedAt,
      }).select('id').single();
      fail(`Insert ${student.label} attempt ${attempt}`, subErr);
      const { error: aiErr } = await db.from('ai_analyses').insert({
        submission_id: sub.id, is_correct: correct, concept_id: q.concept_id,
        root_gap: correct ? null : `Needs another look at ${conceptName(q.concept_id)}`,
        explanation: correct ? 'Seeded correct response.' : 'Seeded misconception evidence for demo trajectories.',
        teacher_report: correct ? 'Seeded correct evidence.' : `Review ${conceptName(q.concept_id)} with this student.`, confidence_score: 0.9,
      });
      fail('Insert matching analysis', aiErr);
      const { error: jobErr } = await db.from('analysis_jobs').insert({ submission_id: sub.id, status: 'done', attempts: 1, run_after: submittedAt });
      fail('Insert completed analysis job', jobErr);
      submissionCount += 1;
    }
  }
  
  // Verified pool items are linked to quiz concepts and explicitly tagged for cleanup.
  const itemRows = [];
  for (const [i, q] of questions.entries()) itemRows.push({
    concept_id: q.concept_id, type: 'short', difficulty: i % 2 ? 'medium' : 'easy',
    content: `[Phase2 Demo] Calculate a simple ${q.topic} example (${i + 2} + 3).`,
    correct_answer: String(i + 5), accepted_answers: [String(i + 5)],
    explanation: 'Add the two quantities carefully.', hint: 'Start with the first quantity and count on.',
    status: 'active', verified: true, verification: { method: 'seeded_fixture', independently_solved: true }, source: 'seed',
  });
  const items = await rows(db.from('concept_items').insert(itemRows).select('id,concept_id,correct_answer'), 'Insert verified seed items');

  const diagnosticSpecs = [
    { slug: 'chidinma', origin: questions[0].concept_id, conclusion: 'Gap closed: prerequisite mastered over the retake window.' },
    { slug: 'kwame', origin: questions[Math.min(1, questions.length - 1)].concept_id, conclusion: 'Gap closed: prerequisite mastered over the retake window.' },
    { slug: 'fatima', origin: questions[Math.min(2, questions.length - 1)].concept_id, conclusion: 'Shared prerequisite remains the threshold concept.' },
  ];
  for (const [di, d] of diagnosticSpecs.entries()) {
    const student = studentBySlug.get(d.slug);
    // Two diagnostics precede the final successful retake; Fatima's remains recent.
    const sessionAt = atWeeksAgo(di < 2 ? 4 : 1, di * 15);
    const { data: session, error } = await db.from('diagnostic_sessions').insert({
      student_id: student.id, quiz_id: quiz.id, attempt_number: 3, origin_concept_id: d.origin,
      status: 'finished', state: { seeded: true, stage: 'finished' },
      conclusion: { status: 'prerequisite_gap', summary: `Threshold concept: ${conceptName(shared)}. ${d.conclusion}`, also_shaky: [] },
      resolved_concept_id: shared, question_count: 2, created_at: sessionAt, finished_at: sessionAt,
    }).select('id').single();
    fail('Insert finished diagnostic', error);
    const diItems = items.filter(i => i.concept_id === shared || i.concept_id === d.origin);
    const stepConcepts = [d.origin, shared];
    const stepRows = stepConcepts.map((conceptId, idx) => ({
      session_id: session.id, step_order: idx + 1, concept_id: conceptId,
      item_id: diItems[idx]?.id ?? null,
      question: { type: 'short', content: `Seed diagnostic check: ${conceptName(conceptId)}.` },
      student_answer: idx === 0 ? '2' : '0', verdict: idx === 0 ? 'correct' : 'incorrect', answered_at: atWeeksAgo(di < 2 ? 4 : 1, di * 15 + idx),
    }));
    fail('Insert diagnostic steps', (await db.from('diagnostic_steps').insert(stepRows)).error);
  }

  for (const [pi, slug] of ['tunde', 'nia'].entries()) {
    const student = studentBySlug.get(slug);
    const conceptId = questions[pi % questions.length].concept_id;
    const selected = items.filter(i => i.concept_id === conceptId).slice(0, 2);
    if (!selected.length) continue;
    const startedAt = atWeeksAgo(1, 90 + pi * 20);
    const { data: session, error } = await db.from('practice_sessions').insert({
      student_id: student.id, concept_id: conceptId, status: 'finished', item_ids: selected.map(i => i.id),
      current_index: selected.length, profile_before: { level: 'gap', score: 0.35 }, profile_after: { level: 'developing', score: 0.55 },
      started_at: startedAt, finished_at: atWeeksAgo(1, 100 + pi * 20),
    }).select('id').single();
    fail('Insert practice session', error);
    const answers = selected.map((item, idx) => ({ session_id: session.id, step_order: idx + 1, item_id: item.id,
      answer: item.correct_answer, verdict: idx === 0 ? 'correct' : 'incorrect', hint_used: idx === 0, answered_at: atWeeksAgo(1, 91 + pi * 20 + idx) }));
    fail('Insert practice answers', (await db.from('practice_answers').insert(answers)).error);
  }

  const { data: timeline, error: timelineErr } = await db.from('quizzes').insert({
    class_id: klass.id, title: '[Demo] Retake timeline (seed)', status: 'closed', max_attempts: 1,
    show_correct_after: 'closed', followups_enabled: true, created_at: atWeeksAgo(2),
  }).select('id').single();
  fail('Insert closed timeline quiz', timelineErr);
  fail('Link timeline quiz questions', (await db.from('quiz_questions').insert(questions.map((q, i) => ({ quiz_id: timeline.id, question_id: q.id, position: i + 1 })))).error);

  console.log('\nPhase 2 demo evidence created');
  console.table([
    { evidence: 'Quiz settings', created: 'max_attempts=3; show_correct_after=submitted' },
    { evidence: 'Retakes', created: `${submissionCount} submissions with analyses and done jobs; attempts 2–3 over six weeks` },
    { evidence: 'Verified items', created: `${items.length} concept_items (source=seed)` },
    { evidence: 'Diagnostics', created: '3 finished sessions with steps; all resolve to shared prerequisite' },
    { evidence: 'Practice', created: '2 finished sessions with answers' },
    { evidence: 'Timeline', created: '1 closed quiz dated two weeks ago' },
  ]);
  console.log(`\nVisible facts: Chidinma, Kwame, and Fatima close the shared prerequisite gap; Nia trends down; Tunde improves a little. Diagnostics trace Chidinma and Kwame to a cleared shared prerequisite and Fatima to the remaining shared prerequisite gap. (Shared prerequisite: ${conceptName(shared)}.)`);
}

console.log(`Running against ${host}...`);
const fixture = await loadFixture();
if (cleanup) {
  await cleanupFixture(fixture);
} else {
  let failed = true;
  try { await seed(fixture); failed = false; }
  finally { if (failed) { try { await cleanupFixture(fixture); } catch (e) { console.error(`Cleanup after failed seed also failed: ${e.message}`); } } }
}
