# GapMap Supabase Migrations

## What these migrations are

These SQL files capture the **current live database schema and RLS posture** of GapMap — reverse-engineered from the tables and policies built incrementally across Chunks 2, 3, 4, and the schools/multi-tenancy work — plus subsequent additive migrations.

They exist so the database can be rebuilt cleanly from scratch if the Supabase project is ever lost, cloned for staging/local development, or audited in version control.

| File | Purpose |
| --- | --- |
| `migrations/0001_initial_schema.sql` | Creates the baseline 8 `public` tables in dependency order (`schools`, `profiles`, `classes`, `class_enrollments`, `questions`, `submissions`, `ai_analyses`, `student_profiles`), constraints, and indexes. |
| `migrations/0002_rls_policies.sql` | Enables Row Level Security on every baseline table and applies the intentional policy set (including deliberate service-role-only gaps and safety-net policies). |
| `migrations/0003_ai_analyses_unique_constraint.sql` | Deduplicates any historical `ai_analyses` rows and adds `UNIQUE (submission_id)` on `ai_analyses`. |
| `migrations/0004_phase1_completion_fields.sql` | Adds `questions.explanation` and `ai_analyses.next_step`. |
| `migrations/0005_quizzes.sql` | Adds `quizzes` and `quiz_questions`, adds `submissions.quiz_id`, backfills `'Quiz 1'` for classes with existing questions, replaces `submissions` uniqueness with `UNIQUE (student_id, quiz_id, question_id)`, and adds safety-net RLS policies. |
| `migrations/0006_analysis_jobs.sql` | Adds `analysis_jobs` async AI queue table with `(status, run_after)` index, service-role-only RLS (zero policies), backfills `'pending'`/`'done'` jobs for all existing submissions, and non-destructively guards/ensures `UNIQUE (submission_id)` on `ai_analyses`. |
| `migrations/0007_table_grants.sql` | Explicitly grants `ALL` on `public` tables, sequences, and functions (plus default privileges for future objects) to `service_role`, grants `SELECT` on `public.profiles` to `authenticated`, and grants `anon` nothing. |
| `migrations/0008_revoke_excess_grants.sql` | Revokes all excess `public` table privileges (and default privileges) from `anon` and `authenticated`, retains only `SELECT` on `public.profiles` for `authenticated`, and drops the unused profile self-update RLS policy. |
| `migrations/0009_concepts.sql` | Adds the controlled concept graph tables (`concepts`, `concept_prerequisites`, `subject_aliases`), seeds baseline subject aliases, adds optional `concept_id` linkage columns on `questions` and `ai_analyses` (plus `concept_flagged` and `suggested_concept`), and enables service-role-only RLS (zero policies) with explicit `service_role` grants. |
| `migrations/0010_class_summaries.sql` | Adds `class_summaries` to persist teacher class reports per `(class_id, quiz_id, group_by)` scope with `(class_id, quiz_id, group_by, generated_at DESC)` index, service-role-only RLS (zero policies), and explicit `service_role` grant. |
| `migrations/0011_soft_delete.sql` | Adds `deleted_at timestamptz NULL` on `classes`, `questions`, and `quizzes`, creates partial active-row indexes, and recreates the defense-in-depth RLS policies from `0002` and `0005` with `deleted_at IS NULL` predicates. |
| `migrations/0012_ai_usage_log.sql` | Adds AI usage telemetry. |
| `migrations/0013_quiz_attempts.sql` | Adds numbered submission attempts and quiz retake and answer-release settings. Existing submissions become attempt 1. |
| `migrations/0014_class_summary_attempt_mode.sql` | Adds the attempt mode used when generating class summaries. |
| `migrations/0015_class_levels_and_school_concepts.sql` | Adds Primary 1–6 and JHS 1–3 class levels, level filters for shared concepts, and school-scoped teacher concepts. It backfills clearly named legacy classes and leaves ambiguous classes unspecified. |
| `migrations/0016_question_generation_metadata.sql` | Adds metadata used by question generation. |
| `migrations/0017_concept_items.sql` | Adds the verified AI item pool linked to concepts. |
| `migrations/0018_canonical_subject_aliases.sql` | Adds canonical aliases for all suggested subjects, normalizes existing class subjects and renames non-colliding concept subjects in place. Name collisions are recorded in `subject_concept_migration_collisions`. |
| `migrations/0019_concept_suggestion_reviews.sql` | Stores class-scoped teacher decisions for AI concept suggestions, including permanent dismissals. |
| `migrations/0020_diagnostic_sessions.sql` | Adds `quizzes.followups_enabled` and service-role-only `diagnostic_sessions` / `diagnostic_steps` tables for adaptive follow-up diagnostics. |
| `migrations/0021_practice_sessions.sql` | Adds service-role-only `practice_sessions` and `practice_answers` tables for targeted student practice and immutable answer evidence. |
| `migrations/0022_concept_profiles_and_progress.sql` | Adds concept-keyed profile fields (`student_profiles.concept_id`, `confidence`, `last_attempt_at`), `analysis_jobs.provider_failures`, and service-role-only `concept_progress` trajectory snapshots. |

---

## Apply order

Run the migrations in this order:

1. `0001_initial_schema.sql` — creates the 8 baseline `public` tables, foreign keys, constraints, and indexes.
2. `0002_rls_policies.sql` — enables RLS on all baseline tables and applies the intentional policy set.
3. `0003_ai_analyses_unique_constraint.sql` — deduplicates historical `ai_analyses` rows and adds `UNIQUE (submission_id)`.
4. `0004_phase1_completion_fields.sql` — adds optional `questions.explanation` and `ai_analyses.next_step`.
5. `0005_quizzes.sql` — adds `quizzes` and `quiz_questions`, backfills `'Quiz 1'` and `submissions.quiz_id`, updates submission uniqueness, and enables quiz RLS.
6. `0006_analysis_jobs.sql` — adds the `analysis_jobs` async AI queue table, backfills jobs for existing submissions, and idempotently verifies `UNIQUE (submission_id)` on `ai_analyses`.
7. `0007_table_grants.sql` — grants `service_role` full privileges (and default privileges) in `public`, grants `authenticated` `SELECT` on `public.profiles` only, and grants `anon` nothing.
8. `0008_revoke_excess_grants.sql` — revokes all excess `public` table privileges (and default privileges) from `anon` and `authenticated`, keeping only `SELECT` on `public.profiles` for `authenticated`, and drops the unused profile self-update RLS policy.
9. `0009_concepts.sql` — creates `concepts`, `concept_prerequisites`, and `subject_aliases` (seeded with baseline subject aliases), adds optional concept linkage columns on `questions` and `ai_analyses`, and enables service-role-only RLS with explicit `service_role` grants.
10. `0010_class_summaries.sql` — creates `class_summaries` to persist teacher class reports per `(class_id, quiz_id, group_by)` scope with service-role-only RLS and explicit `service_role` grant.
11. `0011_soft_delete.sql` — adds `deleted_at` soft-delete columns on `classes`, `questions`, and `quizzes`, partial indexes for active rows, and updates defense-in-depth RLS policies to filter `deleted_at IS NULL`.
12. `0012_ai_usage_log.sql` — adds AI usage telemetry.
13. `0013_quiz_attempts.sql` — adds attempt numbers, replaces submission uniqueness, and adds quiz attempt and answer-release settings.
14. `0014_class_summary_attempt_mode.sql` — adds attempt mode to saved class summaries.
15. `0015_class_levels_and_school_concepts.sql` — adds Primary/JHS levels and school-scoped concept metadata.
16. `0016_question_generation_metadata.sql` — adds question generation metadata.
17. `0017_concept_items.sql` — adds the verified AI item pool.
18. `0018_canonical_subject_aliases.sql` — canonicalizes known subjects and records concept-name collisions without deleting concepts.
19. `0019_concept_suggestion_reviews.sql` — stores teacher review decisions by class and normalized suggestion.
20. `0020_diagnostic_sessions.sql` — adds `quizzes.followups_enabled`, `diagnostic_sessions`, and `diagnostic_steps`.
21. `0021_practice_sessions.sql` — adds `practice_sessions` and `practice_answers`.
22. `0022_concept_profiles_and_progress.sql` — adds concept-keyed profile fields, `analysis_jobs.provider_failures`, and `concept_progress` trajectory snapshots.

After applying `0009_concepts.sql` and `0015_class_levels_and_school_concepts.sql`, optionally apply the **DRAFT** concept graph seed `supabase/seeds/concepts_seed.sql` (see `supabase/seeds/README.md` — needs review by a practising teacher before pilot).

### Option A: Supabase Dashboard SQL Editor

1. Open your Supabase project and go to **SQL Editor**.
2. Paste and run each migration file in the order listed above.

### Option B: Supabase CLI

From the repository root, link to your target Supabase project and push migrations:

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

---

## `0005_quizzes.sql` backfill behaviour

`0005_quizzes.sql` runs inside a single `BEGIN ... COMMIT` transaction:

- **Guard:** Aborts with `RAISE EXCEPTION` if `public.quizzes` already has any rows.
- **Classes with questions:** Every class that has **at least one question** receives a single `published` quiz titled `'Quiz 1'`. Classes with zero questions deliberately receive **no** quiz.
- **Question ordering:** All existing questions in each class are linked into that class's `'Quiz 1'` via `quiz_questions` with `position = row_number() OVER (PARTITION BY class_id ORDER BY created_at ASC, id ASC)`.
- **Submissions:** Every existing submission's `quiz_id` is set to its question's class's `'Quiz 1'`. A self-check aborts the transaction if any submission still has `quiz_id IS NULL`, after which `submissions.quiz_id` is set `NOT NULL`.
- **Uniqueness:** The legacy unique constraint on `submissions(question_id, student_id)` is discovered dynamically from `pg_constraint` and replaced with `UNIQUE (student_id, quiz_id, question_id)`.

### Post-migration verification SQL (read-only)

Run these read-only checks in the Supabase SQL Editor after applying `0005_quizzes.sql`:

```sql
-- 1. Every class with questions has exactly one quiz (expect 0 rows returned)
SELECT c.id AS class_id, count(DISTINCT qz.id) AS quiz_count
FROM public.classes c
JOIN public.questions q ON q.class_id = c.id
LEFT JOIN public.quizzes qz ON qz.class_id = c.id
GROUP BY c.id
HAVING count(DISTINCT qz.id) <> 1;

-- 2. No submission has a NULL quiz_id (expect 0)
SELECT count(*) AS null_quiz_id_submissions
FROM public.submissions
WHERE quiz_id IS NULL;

-- 3. Question counts per quiz equal question counts per class (expect 0 rows returned)
SELECT
  c.id AS class_id,
  qz.id AS quiz_id,
  (SELECT count(*) FROM public.questions q WHERE q.class_id = c.id) AS class_question_count,
  (SELECT count(*) FROM public.quiz_questions qq WHERE qq.quiz_id = qz.id) AS quiz_question_count
FROM public.classes c
JOIN public.quizzes qz ON qz.class_id = c.id
WHERE (SELECT count(*) FROM public.questions q WHERE q.class_id = c.id)
   <> (SELECT count(*) FROM public.quiz_questions qq WHERE qq.quiz_id = qz.id);

-- 4. Summary counts
SELECT
  (SELECT count(*) FROM public.quizzes) AS total_quizzes,
  (SELECT count(*) FROM public.quiz_questions) AS total_quiz_questions,
  (SELECT count(*) FROM public.submissions) AS total_submissions;
```

---

## `0006_analysis_jobs.sql` backfill behaviour

`0006_analysis_jobs.sql` runs inside a single `BEGIN ... COMMIT` transaction:

- **Queue table:** Creates `public.analysis_jobs` with `UNIQUE (submission_id)`, `status IN ('pending', 'processing', 'done', 'failed')`, and index `idx_analysis_jobs_status_run_after` on `(status, run_after)`.
- **RLS:** Enables RLS with **zero policies** (service-role only), matching `public.schools`.
- **Backfill:** Inserts a `'pending'` job for every existing submission without an `ai_analyses` row and a `'done'` job for every existing submission with one, so `GET /submissions/status/:quizId` can query `analysis_jobs` uniformly.
- **Duplicate guard:** Checks `public.ai_analyses` for duplicate `submission_id` rows and aborts with `RAISE EXCEPTION` reporting the duplicate count if any exist (non-destructive). Otherwise ensures `UNIQUE (submission_id)` is present.

### Post-migration verification SQL (read-only)

Run these read-only checks in the Supabase SQL Editor after applying `0006_analysis_jobs.sql`:

```sql
-- 1. Every submission has exactly one analysis_jobs row (expect 0)
SELECT count(*) AS submissions_without_job
FROM public.submissions s
LEFT JOIN public.analysis_jobs j ON j.submission_id = s.id
WHERE j.id IS NULL;

-- 2. Job status distribution
SELECT status, count(*) AS job_count
FROM public.analysis_jobs
GROUP BY status
ORDER BY status;

-- 3. RLS is enabled on analysis_jobs with zero policies (expect rls_enabled = true, policy_count = 0)
SELECT
  c.relrowsecurity AS rls_enabled,
  (SELECT count(*) FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'analysis_jobs') AS policy_count
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relname = 'analysis_jobs';

-- 4. UNIQUE (submission_id) exists on ai_analyses (expect >= 1 row)
SELECT conname
FROM pg_constraint
WHERE conrelid = 'public.ai_analyses'::regclass
  AND contype = 'u';
```

---

## Required post-migration step: seed at least one school

**No self-service school creation flow exists yet.** Because every teacher and student signup validates a `school_code` against `public.schools` (where `is_active = true`), you **must manually seed at least one school** before anyone can register on a fresh database.

Run a statement like the following in the Supabase SQL Editor (which runs with privileged access, bypassing the service-role-only RLS on `schools`):

```sql
INSERT INTO public.schools (school_name, school_code, is_active)
VALUES ('Demo High School', 'DEMO01', true);
```

Store school codes in uppercase (the backend normalizes codes with `.toUpperCase().trim()`).

---

## Notes on the current RLS posture

- **`schools`**: RLS is enabled with **zero policies** by design. Only the backend's `service_role` client can read or write it.
- **`analysis_jobs`**: RLS is enabled with **zero policies** by design. It is an internal backend worker queue accessed exclusively through `service_role`.
- **`concepts`, `concept_prerequisites`, `subject_aliases`**: RLS is enabled with **zero policies** by design. All reads and writes go through the backend's `service_role` client (exposed read-only via `GET /concepts`).
- **`class_summaries`**: RLS is enabled with **zero policies** by design. Persisted teacher reports are read and written exclusively through the backend's `service_role` client after teacher ownership verification.
- **`profiles`**: Users can `SELECT` and `UPDATE` their own row, but there is **deliberately no `INSERT` policy** for the anon/publishable path. Profile creation is handled exclusively by the backend via `service_role` after identity verification.
- **`questions.correct_answer`**: Postgres RLS filters rows, not columns. Enrolled students are protected from seeing `correct_answer` at the **application layer** (explicit column selection in student-facing backend queries), not by RLS alone.
- **`classes`, `quizzes`, `quiz_questions`, `submissions`, `ai_analyses`, `student_profiles`**: Policies exist as defense-in-depth / safety nets; in current practice, the backend accesses these via the `service_role` client.
