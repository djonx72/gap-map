# GapMap Supabase Migrations

## What these migrations are

These SQL files capture the **current live database schema and RLS posture** of GapMap — reverse-engineered from the tables and policies built incrementally across Chunks 2, 3, 4, and the schools/multi-tenancy work — rather than a greenfield redesign.

They exist so the database can be rebuilt cleanly from scratch if the Supabase project is ever lost, cloned for staging/local development, or audited in version control.

| File | Purpose |
| --- | --- |
| `migrations/0001_initial_schema.sql` | Creates all 8 `public` tables in dependency order (`schools`, `profiles`, `classes`, `class_enrollments`, `questions`, `submissions`, `ai_analyses`, `student_profiles`), constraints, and indexes. |
| `migrations/0002_rls_policies.sql` | Enables Row Level Security on every table and applies the current, intentional policy set (including deliberate service-role-only gaps and safety-net policies). |

---

## Applying to a blank Supabase project

Run the migrations **in order** (`0001` first, then `0002`).

### Option A: Supabase Dashboard SQL Editor

1. Open your blank Supabase project and go to **SQL Editor**.
2. Paste and run the full contents of `supabase/migrations/0001_initial_schema.sql`.
3. Paste and run the full contents of `supabase/migrations/0002_rls_policies.sql`.

### Option B: Supabase CLI

From the repository root, link to your target Supabase project and push migrations:

```bash
supabase link --project-ref <your-project-ref>
supabase db push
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
- **`profiles`**: Users can `SELECT` and `UPDATE` their own row, but there is **deliberately no `INSERT` policy** for the anon/publishable path. Profile creation is handled exclusively by the backend via `service_role` after identity verification.
- **`questions.correct_answer`**: Postgres RLS filters rows, not columns. Enrolled students are protected from seeing `correct_answer` at the **application layer** (explicit column selection in student-facing backend queries), not by RLS alone.
- **`classes`, `submissions`, `ai_analyses`, `student_profiles`**: Policies exist as defense-in-depth / safety nets; in current practice, the backend accesses these via the `service_role` client.
