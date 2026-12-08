-- =============================================================================
-- GapMap — 0002_rls_policies.sql
-- =============================================================================
-- Prerequisites: 0001_initial_schema.sql
--
-- Row Level Security (RLS) posture capturing the current, intentional live
-- configuration across all 8 tables.
--
-- Several deliberate design choices are preserved here:
--   - schools has RLS enabled with ZERO policies (service-role only).
--   - profiles has NO anon/publishable INSERT policy (created via backend
--     service-role client after server-side identity verification).
--   - Column-level hiding of questions.correct_answer is enforced in
--     application code, NOT by Postgres RLS (which filters rows, not columns).
--   - Policies on classes, submissions, ai_analyses, and student_profiles act
--     as defense-in-depth / safety nets while the backend currently operates on
--     them via the service-role client.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. schools
-- -----------------------------------------------------------------------------
-- RLS enabled with deliberately ZERO policies.
-- This table is intentionally accessible only via the backend service-role key.
-- Do NOT add anon/authenticated policies here unless direct client access is
-- explicitly designed and approved.
ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 2. profiles
-- -----------------------------------------------------------------------------
-- Users can SELECT and UPDATE their own profile row.
-- There is deliberately NO INSERT policy for the anon/publishable path:
-- profile creation happens exclusively through the backend's service-role
-- client after server-side identity verification.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can select own profile"
  ON public.profiles
  FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Users can update own profile"
  ON public.profiles
  FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- -----------------------------------------------------------------------------
-- 3. classes
-- -----------------------------------------------------------------------------
-- Teachers can SELECT and INSERT their own classes.
-- In practice, class creation is also performed via the backend's service-role
-- client with application-level checks; these policies serve as defense-in-depth.
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Teachers can select own classes"
  ON public.classes
  FOR SELECT
  USING (auth.uid() = teacher_id);

CREATE POLICY "Teachers can insert own classes"
  ON public.classes
  FOR INSERT
  WITH CHECK (auth.uid() = teacher_id);

-- -----------------------------------------------------------------------------
-- 4. class_enrollments
-- -----------------------------------------------------------------------------
-- Students can INSERT their own enrollments.
-- Students can SELECT their own enrollments, and teachers can SELECT
-- enrollments belonging to their own classes.
ALTER TABLE public.class_enrollments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Students can insert own enrollment"
  ON public.class_enrollments
  FOR INSERT
  WITH CHECK (auth.uid() = student_id);

CREATE POLICY "Students and class teachers can select enrollments"
  ON public.class_enrollments
  FOR SELECT
  USING (
    auth.uid() = student_id
    OR EXISTS (
      SELECT 1
      FROM public.classes c
      WHERE c.id = class_enrollments.class_id
        AND c.teacher_id = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------
-- 5. questions
-- -----------------------------------------------------------------------------
-- IMPORTANT: Postgres RLS filters ROWS, not COLUMNS — it cannot natively hide
-- just the `correct_answer` column from a student while returning the rest of
-- the row. Protection against students seeing `correct_answer` is enforced at
-- the APPLICATION layer via explicit column selection in student-facing
-- backend queries (e.g. `questionService.getQuizQuestions`), NOT by RLS.
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.questions IS
  'RLS filters rows, not columns: Postgres RLS does not hide correct_answer from enrolled students. Column-level filtering of correct_answer is enforced at the application layer via explicit column selection in student-facing backend endpoints.';

CREATE POLICY "Teachers can manage own questions"
  ON public.questions
  FOR ALL
  USING (auth.uid() = teacher_id)
  WITH CHECK (auth.uid() = teacher_id);

CREATE POLICY "Enrolled students can select class questions"
  ON public.questions
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.class_enrollments ce
      WHERE ce.class_id = questions.class_id
        AND ce.student_id = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------
-- 6. submissions
-- -----------------------------------------------------------------------------
-- Safety-net SELECT policies: students can read their own submissions, and
-- teachers can read submissions for questions in their own classes.
-- In current practice, the backend writes to submissions exclusively via the
-- service-role client, and the frontend never queries this table directly.
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Students can select own submissions"
  ON public.submissions
  FOR SELECT
  USING (auth.uid() = student_id);

CREATE POLICY "Teachers can select submissions in own classes"
  ON public.submissions
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.questions q
      JOIN public.classes c ON c.id = q.class_id
      WHERE q.id = submissions.question_id
        AND c.teacher_id = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------
-- 7. ai_analyses
-- -----------------------------------------------------------------------------
-- Safety-net SELECT policies: students can read analyses for their own
-- submissions, and teachers can read analyses for submissions in their own
-- classes. In current practice, the backend writes exclusively via the
-- service-role client and the frontend never queries this table directly.
ALTER TABLE public.ai_analyses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Students can select own ai analyses"
  ON public.ai_analyses
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.submissions s
      WHERE s.id = ai_analyses.submission_id
        AND s.student_id = auth.uid()
    )
  );

CREATE POLICY "Teachers can select ai analyses in own classes"
  ON public.ai_analyses
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.submissions s
      JOIN public.questions q ON q.id = s.question_id
      JOIN public.classes c ON c.id = q.class_id
      WHERE s.id = ai_analyses.submission_id
        AND c.teacher_id = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------
-- 8. student_profiles
-- -----------------------------------------------------------------------------
-- Safety-net SELECT policies: students can read their own topic profiles, and
-- teachers can read profiles for students enrolled in their own classes.
-- In current practice, the backend writes exclusively via the service-role
-- client and the frontend never queries this table directly.
ALTER TABLE public.student_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Students can select own student profiles"
  ON public.student_profiles
  FOR SELECT
  USING (auth.uid() = student_id);

CREATE POLICY "Teachers can select student profiles in own classes"
  ON public.student_profiles
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.class_enrollments ce
      JOIN public.classes c ON c.id = ce.class_id
      WHERE ce.student_id = student_profiles.student_id
        AND c.teacher_id = auth.uid()
    )
  );
