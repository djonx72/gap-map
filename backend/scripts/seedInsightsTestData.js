/**
 * DEVELOPMENT-ONLY seed script for GapMap Phase 1 Teacher Insights testing.
 *
 * Usage (from repo root or backend/):
 *   Dry-run (prints target Supabase URL and exits):
 *     node backend/scripts/seedInsightsTestData.js --class-code ABC123
 *
 *   Seed 8 synthetic students + submissions + ai_analyses into an existing class:
 *     node backend/scripts/seedInsightsTestData.js --class-code ABC123 --confirm
 *
 *   Remove all @seed.gapmap.test auth users (cascades to profiles, enrollments,
 *   submissions, ai_analyses, and student_profiles):
 *     node backend/scripts/seedInsightsTestData.js --cleanup --confirm
 *
 *   Remove only seed users created for a specific class code:
 *     node backend/scripts/seedInsightsTestData.js --cleanup --class-code ABC123 --confirm
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load backend/.env regardless of whether the script is invoked from repo root or backend/
dotenv.config({ path: path.resolve(__dirname, '../.env') });

// ── 1. Non-negotiable production guard ────────────────────────────────────────
if (process.env.NODE_ENV === 'production') {
  console.error('REFUSED: seedInsightsTestData.js cannot run when NODE_ENV === "production".');
  process.exit(1);
}

const SEED_EMAIL_DOMAIN = '@seed.gapmap.test';
const SEED_NAME_PREFIX = 'Seed ';

// ── 2. CLI argument parsing ───────────────────────────────────────────────────
function parseArgs(argv) {
  const args = {
    confirm: false,
    cleanup: false,
    classCode: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--confirm') {
      args.confirm = true;
    } else if (token === '--cleanup') {
      args.cleanup = true;
    } else if (token === '--class-code') {
      args.classCode = argv[i + 1] ? String(argv[i + 1]).trim().toUpperCase() : null;
      i += 1;
    } else if (token.startsWith('--class-code=')) {
      args.classCode = token.slice('--class-code='.length).trim().toUpperCase();
    }
  }

  return args;
}

const cli = parseArgs(process.argv.slice(2));
const targetUrl = process.env.SUPABASE_URL || '(SUPABASE_URL not set)';

// ── 3. Non-negotiable --confirm guard (dry-run before touching DB) ────────────
if (!cli.confirm) {
  console.log('DRY RUN — no changes made (pass --confirm to execute).');
  console.log(`Target Supabase URL: ${targetUrl}`);
  if (cli.cleanup) {
    console.log(
      cli.classCode
        ? `Mode: --cleanup (would delete @seed.gapmap.test users for class code ${cli.classCode})`
        : 'Mode: --cleanup (would delete ALL @seed.gapmap.test users and cascaded rows)'
    );
  } else {
    console.log(
      `Mode: seed (class code: ${cli.classCode || '<missing --class-code CODE>'})`
    );
  }
  console.log('\nRe-run with --confirm to proceed:');
  if (cli.cleanup) {
    console.log(
      `  node backend/scripts/seedInsightsTestData.js --cleanup${cli.classCode ? ` --class-code ${cli.classCode}` : ''} --confirm`
    );
  } else {
    console.log(
      `  node backend/scripts/seedInsightsTestData.js --class-code ${cli.classCode || 'ABC123'} --confirm`
    );
  }
  process.exit(0);
}

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('ERROR: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in backend/.env.');
  process.exit(1);
}

// Import supabaseAdmin only after safety guards pass
const { default: supabaseAdmin } = await import('../lib/supabaseAdmin.js');

// ── 4. Helpers ────────────────────────────────────────────────────────────────
function normaliseTopicKey(topic) {
  return String(topic ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

const SEED_STUDENTS = [
  { slug: 'amara', fullName: `${SEED_NAME_PREFIX}Amara Okafor`, profile: 'strong' },
  { slug: 'david', fullName: `${SEED_NAME_PREFIX}David Mensah`, profile: 'strong' },
  { slug: 'chidinma', fullName: `${SEED_NAME_PREFIX}Chidinma Eze`, profile: 'weak_topic_1a' },
  { slug: 'kwame', fullName: `${SEED_NAME_PREFIX}Kwame Boateng`, profile: 'weak_topic_1b' },
  { slug: 'fatima', fullName: `${SEED_NAME_PREFIX}Fatima Bello`, profile: 'weak_topic_2' },
  { slug: 'tunde', fullName: `${SEED_NAME_PREFIX}Tunde Adeyemi`, profile: 'struggling' },
  { slug: 'nia', fullName: `${SEED_NAME_PREFIX}Nia Kamau`, profile: 'fallback_and_blank' },
  { slug: 'samuel', fullName: `${SEED_NAME_PREFIX}Samuel Osei`, profile: 'no_submissions' },
];

function buildWrongAnswerContent(question) {
  if (question.type === 'mcq' && Array.isArray(question.options) && question.options.length > 0) {
    const wrongOpt = question.options.find(
      (opt) => String(opt).trim().toLowerCase() !== String(question.correct_answer).trim().toLowerCase()
    );
    return wrongOpt ?? question.options[0];
  }
  if (question.type === 'math') {
    return 'Incorrect intermediate step leading to wrong final value';
  }
  return 'Partial attempt missing key concept';
}

function buildSubmissionAndAnalysis({
  studentProfile,
  question,
  questionIndex,
  primaryWeakTopicKey,
  secondaryWeakTopicKey,
}) {
  const topicKey = normaliseTopicKey(question.topic);
  const topicLabel = String(question.topic).trim();

  // Special case: fallback on Q0, blank answer on Q1, mixed on Q2+
  if (studentProfile === 'fallback_and_blank') {
    if (questionIndex === 0) {
      return {
        outcome: 'fallback',
        answer_content: buildWrongAnswerContent(question),
        analysis: {
          is_correct: false,
          root_gap: 'Unable to diagnose — AI engine error',
          explanation: 'We could not analyse your answer right now. Your teacher has been notified.',
          teacher_report:
            'AI engine failed to analyse this submission. Please try again or contact support.',
          confidence_score: 0.0,
        },
      };
    }
    if (questionIndex === 1) {
      return {
        outcome: 'blank',
        answer_content: '',
        analysis: {
          is_correct: false,
          root_gap: 'No answer submitted',
          explanation:
            'It looks like you did not submit an answer. Give it a try — there are no wrong attempts!',
          teacher_report:
            'Student submitted a blank answer. No diagnostic possible. Follow up to check if there was a technical issue or if the student chose not to attempt the question.',
          confidence_score: 1.0,
        },
      };
    }
    const isCorrect = questionIndex % 2 === 0;
    return isCorrect
      ? {
          outcome: 'correct',
          answer_content: question.correct_answer,
          analysis: {
            is_correct: true,
            root_gap: null,
            explanation: 'Well done! Your answer shows solid understanding of this concept.',
            teacher_report: `Student demonstrated accurate understanding of ${topicLabel}.`,
            confidence_score: 0.93,
          },
        }
      : {
          outcome: 'incorrect',
          answer_content: buildWrongAnswerContent(question),
          analysis: {
            is_correct: false,
            root_gap: `Procedural step skipped in ${topicLabel}`,
            explanation: `You are close, but review each step carefully when working on ${topicLabel}.`,
            teacher_report: `Student skipped a required intermediate step on ${topicLabel}. Review worked examples step by step.`,
            confidence_score: 0.86,
          },
        };
  }

  let isCorrect = true;
  let rootGap = `Conceptual gap in ${topicLabel}`;
  let explanation = `Good effort! Revisit the core rule for ${topicLabel} and try checking your steps.`;
  let teacherReport = `Student showed a conceptual misunderstanding in ${topicLabel}. Re-teach with a guided worked example.`;

  if (studentProfile === 'strong') {
    isCorrect = true;
  } else if (studentProfile === 'weak_topic_1a') {
    isCorrect = topicKey !== primaryWeakTopicKey;
    rootGap = `Misapplying core rule in ${topicLabel}`;
    teacherReport = `Student repeatedly misapplied the core rule in ${topicLabel}. Recommend targeted small-group practice.`;
  } else if (studentProfile === 'weak_topic_1b') {
    isCorrect = topicKey !== primaryWeakTopicKey;
    // Deliberately varied casing + trailing space to exercise case-insensitive common_gaps grouping
    rootGap = `misapplying core rule in ${topicLabel} `;
    teacherReport = `Student struggled with the foundational rule in ${topicLabel} despite strong performance elsewhere.`;
  } else if (studentProfile === 'weak_topic_2') {
    if (topicKey === secondaryWeakTopicKey) {
      isCorrect = false;
      rootGap = `Incomplete reasoning in ${topicLabel}`;
      teacherReport = `Student struggled to connect prerequisite steps in ${topicLabel}.`;
    } else if (topicKey === primaryWeakTopicKey) {
      isCorrect = questionIndex % 2 === 0;
      rootGap = `Misapplying core rule in ${topicLabel}`;
      teacherReport = `Inconsistent accuracy on ${topicLabel}; check whether the student can explain the rule aloud.`;
    } else {
      isCorrect = true;
    }
  } else if (studentProfile === 'struggling') {
    isCorrect = questionIndex % 4 === 3;
    rootGap =
      topicKey === primaryWeakTopicKey
        ? `Misapplying core rule in ${topicLabel}`
        : `Foundational prerequisite gap in ${topicLabel}`;
    teacherReport = `Student needs foundational scaffolding on ${topicLabel} before independent practice.`;
  }

  if (isCorrect) {
    return {
      outcome: 'correct',
      answer_content: question.correct_answer,
      analysis: {
        is_correct: true,
        root_gap: null,
        explanation: 'Great work! Your answer is correct and clearly reasoned.',
        teacher_report: `Student answered this ${topicLabel} question accurately.`,
        confidence_score: 0.94,
      },
    };
  }

  return {
    outcome: 'incorrect',
    answer_content: buildWrongAnswerContent(question),
    analysis: {
      is_correct: false,
      root_gap: rootGap,
      explanation,
      teacher_report: teacherReport,
      confidence_score: 0.87,
    },
  };
}

// ── 5. Cleanup mode ───────────────────────────────────────────────────────────
async function runCleanup() {
  console.log(`Cleaning up seed auth users on ${targetUrl}...`);

  const targetPrefix = cli.classCode ? `seed.${cli.classCode.toLowerCase()}.` : null;
  const usersToDelete = [];
  let page = 1;
  const perPage = 1000;

  while (true) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage });
    if (error) {
      throw new Error(`Failed to list auth users: ${error.message}`);
    }

    const users = data?.users || [];
    for (const user of users) {
      const email = (user.email || '').toLowerCase();
      if (!email.endsWith(SEED_EMAIL_DOMAIN)) continue;
      if (targetPrefix && !email.startsWith(targetPrefix)) continue;
      usersToDelete.push({ id: user.id, email });
    }

    if (users.length < perPage) break;
    page += 1;
  }

  if (usersToDelete.length === 0) {
    console.log('No matching @seed.gapmap.test users found. Nothing to delete.');
    return;
  }

  let deleted = 0;
  for (const user of usersToDelete) {
    const { error } = await supabaseAdmin.auth.admin.deleteUser(user.id);
    if (error) {
      console.error(`  Failed to delete ${user.email}: ${error.message}`);
    } else {
      deleted += 1;
    }
  }

  console.log(
    `Cleanup complete: deleted ${deleted}/${usersToDelete.length} seed auth user(s) ` +
      '(cascaded to profiles, class_enrollments, submissions, ai_analyses, and student_profiles).'
  );
}

// ── 6. Seed mode ──────────────────────────────────────────────────────────────
async function runSeed() {
  if (!cli.classCode) {
    console.error('ERROR: --class-code <CODE> is required when seeding.');
    process.exit(1);
  }

  console.log(`Seeding test data on ${targetUrl} for class code ${cli.classCode}...`);

  // Look up existing class
  const { data: classRow, error: classErr } = await supabaseAdmin
    .from('classes')
    .select('id, name, subject, class_code, school_id')
    .eq('class_code', cli.classCode)
    .maybeSingle();

  if (classErr) {
    throw new Error(`Failed to look up class: ${classErr.message}`);
  }
  if (!classRow) {
    console.error(`ERROR: No class found with class_code "${cli.classCode}".`);
    process.exit(1);
  }

  // Look up school_name for profiles.school_name (nullable if class has no school_id)
  let schoolName = null;
  if (classRow.school_id) {
    const { data: schoolRow, error: schoolErr } = await supabaseAdmin
      .from('schools')
      .select('school_name')
      .eq('id', classRow.school_id)
      .maybeSingle();

    if (schoolErr) {
      throw new Error(`Failed to look up school: ${schoolErr.message}`);
    }
    schoolName = schoolRow?.school_name ?? null;
  }

  // Load existing questions in the class
  const { data: questions, error: qErr } = await supabaseAdmin
    .from('questions')
    .select('id, topic, type, difficulty, content, correct_answer, options, created_at')
    .eq('class_id', classRow.id)
    .order('created_at', { ascending: true });

  if (qErr) {
    throw new Error(`Failed to load class questions: ${qErr.message}`);
  }

  const classQuestions = questions || [];
  const uniqueTopicKeys = [...new Set(classQuestions.map((q) => normaliseTopicKey(q.topic)))];
  const primaryWeakTopicKey = uniqueTopicKeys[0] ?? null;
  const secondaryWeakTopicKey = uniqueTopicKeys[1] ?? primaryWeakTopicKey;

  const classTag = classRow.class_code.toLowerCase();
  const seedPassword = `SeedPass!${Date.now()}`;
  const createdStudents = [];

  for (const spec of SEED_STUDENTS) {
    const email = `seed.${classTag}.${spec.slug}${SEED_EMAIL_DOMAIN}`;

    const { data: createdAuth, error: authErr } = await supabaseAdmin.auth.admin.createUser({
      email,
      password: seedPassword,
      email_confirm: true,
      user_metadata: { seed: true, class_code: classRow.class_code },
    });

    if (authErr) {
      throw new Error(
        `Failed to create auth user ${email}: ${authErr.message} ` +
          '(Tip: run with --cleanup --confirm first if this class was already seeded.)'
      );
    }

    const studentId = createdAuth.user.id;

    const { error: profileErr } = await supabaseAdmin.from('profiles').insert([
      {
        id: studentId,
        full_name: spec.fullName,
        role: 'student',
        school_id: classRow.school_id,
        school_name: schoolName,
      },
    ]);
    if (profileErr) {
      throw new Error(`Failed to insert profile for ${email}: ${profileErr.message}`);
    }

    const { error: enrollErr } = await supabaseAdmin.from('class_enrollments').insert([
      {
        class_id: classRow.id,
        student_id: studentId,
      },
    ]);
    if (enrollErr) {
      throw new Error(`Failed to enrol ${email}: ${enrollErr.message}`);
    }

    createdStudents.push({ id: studentId, email, ...spec });
  }

  // Insert submissions & matching ai_analyses
  const counts = {
    submissions: 0,
    correct: 0,
    incorrect: 0,
    blank: 0,
    fallback: 0,
  };

  const baseTime = Date.now() - 60 * 60 * 1000; // 1 hour ago

  for (let sIdx = 0; sIdx < createdStudents.length; sIdx += 1) {
    const student = createdStudents[sIdx];
    if (student.profile === 'no_submissions') continue;

    for (let qIdx = 0; qIdx < classQuestions.length; qIdx += 1) {
      const question = classQuestions[qIdx];
      const built = buildSubmissionAndAnalysis({
        studentProfile: student.profile,
        question,
        questionIndex: qIdx,
        primaryWeakTopicKey,
        secondaryWeakTopicKey,
      });

      const submittedAt = new Date(baseTime + (sIdx * 10 + qIdx) * 60 * 1000).toISOString();

      const { data: subRow, error: subErr } = await supabaseAdmin
        .from('submissions')
        .insert([
          {
            question_id: question.id,
            student_id: student.id,
            answer_content: built.answer_content,
            submitted_at: submittedAt,
          },
        ])
        .select('id')
        .single();

      if (subErr) {
        throw new Error(`Failed to insert submission for ${student.email}: ${subErr.message}`);
      }

      const { error: aiErr } = await supabaseAdmin.from('ai_analyses').insert([
        {
          submission_id: subRow.id,
          ...built.analysis,
        },
      ]);

      if (aiErr) {
        throw new Error(`Failed to insert ai_analysis for ${student.email}: ${aiErr.message}`);
      }

      counts.submissions += 1;
      counts[built.outcome] += 1;
    }
  }

  // Summary output
  console.log('\nSeed complete!');
  console.log(`  Class       : ${classRow.name} (${classRow.subject}) [${classRow.class_code}]`);
  console.log(`  Class ID    : ${classRow.id}`);
  console.log(`  Questions   : ${classQuestions.length} across ${uniqueTopicKeys.length} topic(s)`);
  console.log(`  Students    : ${createdStudents.length} created and enrolled (@seed.gapmap.test)`);
  console.log(
    `  Submissions : ${counts.submissions} total ` +
      `(correct: ${counts.correct}, incorrect: ${counts.incorrect}, blank: ${counts.blank}, fallback: ${counts.fallback})`
  );
  if (classQuestions.length === 0) {
    console.log('  Note        : Class had 0 questions, so no submissions or ai_analyses were inserted.');
  }
  console.log('\nSeeded student archetypes:');
  for (const s of createdStudents) {
    console.log(`  - ${s.fullName} (${s.profile})`);
  }
  console.log('\nTo clean up these seed records later:');
  console.log(
    `  node backend/scripts/seedInsightsTestData.js --cleanup --class-code ${classRow.class_code} --confirm`
  );
}

// ── 7. Main entry ─────────────────────────────────────────────────────────────
try {
  if (cli.cleanup) {
    await runCleanup();
  } else {
    await runSeed();
  }
} catch (err) {
  console.error(`ERROR: ${err.message}`);
  process.exit(1);
}
