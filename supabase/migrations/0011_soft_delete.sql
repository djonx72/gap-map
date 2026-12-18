-- =============================================================================
-- GapMap — 0011_soft_delete.sql
-- =============================================================================
-- Prerequisites: 0001_initial_schema.sql, 0002_rls_policies.sql,
--                0003_ai_analyses_unique_constraint.sql,
--                0004_phase1_completion_fields.sql,
--                0005_quizzes.sql, 0006_analysis_jobs.sql,
--                0007_table_grants.sql, 0008_revoke_excess_grants.sql,
--                0009_concepts.sql, 0010_class_summaries.sql
--
-- Adds soft-delete (`deleted_at timestamptz NULL`) to `classes`, `questions`,
-- and `quizzes` so records can be hidden without destroying student history,
-- creates partial indexes for active-row queries, and recreates the defense-in-depth
-- RLS SELECT/ALL policies from 0002 and 0005 with `deleted_at IS NULL` predicates.
--
-- Note: Browser roles (`anon`, `authenticated`) have zero table grants on these
-- tables (migration 0008); the RLS policy updates below are defense-in-depth.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Soft-delete columns
-- -----------------------------------------------------------------------------
ALTER TABLE public.classes
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz NULL;

ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz NULL;

ALTER TABLE public.quizzes
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz NULL;

-- -----------------------------------------------------------------------------
-- 2. Partial indexes on active rows (deleted_at IS NULL)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_classes_teacher_active
  ON public.classes (teacher_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_classes_school_active
  ON public.classes (school_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_questions_class_active
  ON public.questions (class_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_quizzes_class_active
  ON public.quizzes (class_id)
  WHERE deleted_at IS NULL;

-- -----------------------------------------------------------------------------
-- 3. Defense-in-depth RLS policy updates (from 0002 & 0005)
-- -----------------------------------------------------------------------------

-- classes
DROP POLICY IF EXISTS "Teachers can select own classes" ON public.classes;
CREATE POLICY "Teachers can select own classes"
  ON public.classes
  FOR SELECT
  USING (
    auth.uid() = teacher_id
    AND deleted_at IS NULL
  );

-- class_enrollments
DROP POLICY IF EXISTS "Students and class teachers can select enrollments" ON public.class_enrollments;
CREATE POLICY "Students and class teachers can select enrollments"
  ON public.class_enrollments
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.classes c
      WHERE c.id = class_enrollments.class_id
        AND c.deleted_at IS NULL
        AND (
          auth.uid() = class_enrollments.student_id
          OR c.teacher_id = auth.uid()
        )
    )
  );

-- questions
DROP POLICY IF EXISTS "Teachers can manage own questions" ON public.questions;
CREATE POLICY "Teachers can manage own questions"
  ON public.questions
  FOR ALL
  USING (
    auth.uid() = teacher_id
    AND deleted_at IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.classes c
      WHERE c.id = questions.class_id
        AND c.deleted_at IS NULL
    )
  )
  WITH CHECK (auth.uid() = teacher_id);

DROP POLICY IF EXISTS "Enrolled students can select class questions" ON public.questions;
CREATE POLICY "Enrolled students can select class questions"
  ON public.questions
  FOR SELECT
  USING (
    deleted_at IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.class_enrollments ce
      JOIN public.classes c ON c.id = ce.class_id
      WHERE ce.class_id = questions.class_id
        AND ce.student_id = auth.uid()
        AND c.deleted_at IS NULL
    )
  );

-- submissions
DROP POLICY IF EXISTS "Teachers can select submissions in own classes" ON public.submissions;
CREATE POLICY "Teachers can select submissions in own classes"
  ON public.submissions
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.questions q
      JOIN public.classes c ON c.id = q.class_id
      JOIN public.quizzes qz ON qz.id = submissions.quiz_id
      WHERE q.id = submissions.question_id
        AND c.teacher_id = auth.uid()
        AND q.deleted_at IS NULL
        AND c.deleted_at IS NULL
        AND qz.deleted_at IS NULL
    )
  );

-- ai_analyses
DROP POLICY IF EXISTS "Teachers can select ai analyses in own classes" ON public.ai_analyses;
CREATE POLICY "Teachers can select ai analyses in own classes"
  ON public.ai_analyses
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.submissions s
      JOIN public.questions q ON q.id = s.question_id
      JOIN public.classes c ON c.id = q.class_id
      JOIN public.quizzes qz ON qz.id = s.quiz_id
      WHERE s.id = ai_analyses.submission_id
        AND c.teacher_id = auth.uid()
        AND q.deleted_at IS NULL
        AND c.deleted_at IS NULL
        AND qz.deleted_at IS NULL
    )
  );

-- student_profiles
DROP POLICY IF EXISTS "Teachers can select student profiles in own classes" ON public.student_profiles;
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
        AND c.deleted_at IS NULL
    )
  );

-- quizzes
DROP POLICY IF EXISTS "Teachers can manage quizzes in own classes" ON public.quizzes;
CREATE POLICY "Teachers can manage quizzes in own classes"
  ON public.quizzes
  FOR ALL
  USING (
    deleted_at IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.classes c
      WHERE c.id = quizzes.class_id
        AND c.teacher_id = auth.uid()
        AND c.deleted_at IS NULL
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.classes c
      WHERE c.id = quizzes.class_id
        AND c.teacher_id = auth.uid()
        AND c.deleted_at IS NULL
    )
  );

DROP POLICY IF EXISTS "Enrolled students can select published or closed quizzes" ON public.quizzes;
CREATE POLICY "Enrolled students can select published or closed quizzes"
  ON public.quizzes
  FOR SELECT
  USING (
    deleted_at IS NULL
    AND status IN ('published', 'closed')
    AND EXISTS (
      SELECT 1
      FROM public.class_enrollments ce
      JOIN public.classes c ON c.id = ce.class_id
      WHERE ce.class_id = quizzes.class_id
        AND ce.student_id = auth.uid()
        AND c.deleted_at IS NULL
    )
  );

-- quiz_questions
DROP POLICY IF EXISTS "Teachers can manage quiz_questions in own classes" ON public.quiz_questions;
CREATE POLICY "Teachers can manage quiz_questions in own classes"
  ON public.quiz_questions
  FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM public.quizzes qz
      JOIN public.classes c ON c.id = qz.class_id
      JOIN public.questions q ON q.id = quiz_questions.question_id
      WHERE qz.id = quiz_questions.quiz_id
        AND c.teacher_id = auth.uid()
        AND qz.deleted_at IS NULL
        AND c.deleted_at IS NULL
        AND q.deleted_at IS NULL
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.quizzes qz
      JOIN public.classes c ON c.id = qz.class_id
      JOIN public.questions q ON q.id = quiz_questions.question_id
      WHERE qz.id = quiz_questions.quiz_id
        AND c.teacher_id = auth.uid()
        AND qz.deleted_at IS NULL
        AND c.deleted_at IS NULL
        AND q.deleted_at IS NULL
    )
  );

DROP POLICY IF EXISTS "Enrolled students can select quiz_questions of visible quizzes" ON public.quiz_questions;
CREATE POLICY "Enrolled students can select quiz_questions of visible quizzes"
  ON public.quiz_questions
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.quizzes qz
      JOIN public.classes c ON c.id = qz.class_id
      JOIN public.questions q ON q.id = quiz_questions.question_id
      JOIN public.class_enrollments ce ON ce.class_id = qz.class_id
      WHERE qz.id = quiz_questions.quiz_id
        AND qz.status IN ('published', 'closed')
        AND ce.student_id = auth.uid()
        AND qz.deleted_at IS NULL
        AND c.deleted_at IS NULL
        AND q.deleted_at IS NULL
    )
  );

COMMIT;
