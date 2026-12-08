-- =============================================================================
-- GapMap — 0005_quizzes.sql
-- =============================================================================
-- Prerequisites: 0001_initial_schema.sql, 0002_rls_policies.sql,
--                0003_ai_analyses_unique_constraint.sql,
--                0004_phase1_completion_fields.sql
--
-- Introduces the `quizzes` and `quiz_questions` entities so teachers can group
-- questions into named, ordered quizzes inside a class and add new questions
-- later without invalidating students' completed quizzes.
--
-- Runs as a single atomic transaction:
--   1. Creates `public.quizzes` and `public.quiz_questions`
--   2. Adds nullable `submissions.quiz_id` + indexes
--   3. Backfills a published 'Quiz 1' for every class with >= 1 question
--      (classes with zero questions get no quiz)
--   4. Links all existing questions in creation order and sets submissions.quiz_id
--   5. Verifies zero NULL submissions.quiz_id rows, then sets NOT NULL
--   6. Dynamically drops the legacy UNIQUE (question_id, student_id) constraint
--      and replaces it with UNIQUE (student_id, quiz_id, question_id)
--   7. Enables RLS + safety-net policies on `quizzes` and `quiz_questions`
--
-- Note: RLS policies here act as a defense-in-depth safety net. The backend
-- service-role client with application-layer authorization is the real
-- enforcement boundary.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. quizzes
-- -----------------------------------------------------------------------------
CREATE TABLE public.quizzes (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id   uuid        NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  title      text        NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 150),
  status     text        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'closed')),
  due_at     timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 2. quiz_questions
-- -----------------------------------------------------------------------------
CREATE TABLE public.quiz_questions (
  quiz_id     uuid        NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  question_id uuid        NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  position    integer     NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (quiz_id, question_id)
);

-- -----------------------------------------------------------------------------
-- 3. submissions.quiz_id (nullable until backfill completes)
-- -----------------------------------------------------------------------------
ALTER TABLE public.submissions
  ADD COLUMN quiz_id uuid REFERENCES public.quizzes(id) ON DELETE CASCADE;

-- -----------------------------------------------------------------------------
-- 4. Indexes
-- -----------------------------------------------------------------------------
CREATE INDEX idx_quizzes_class_id
  ON public.quizzes (class_id);

CREATE INDEX idx_quiz_questions_question_id
  ON public.quiz_questions (question_id);

CREATE INDEX idx_quiz_questions_quiz_id_position
  ON public.quiz_questions (quiz_id, position);

CREATE INDEX idx_submissions_quiz_id
  ON public.submissions (quiz_id);

-- -----------------------------------------------------------------------------
-- 5. Backfill existing classes, questions, and submissions
-- -----------------------------------------------------------------------------
-- Guard: abort immediately if `quizzes` already contains rows.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.quizzes) THEN
    RAISE EXCEPTION 'Aborting 0005_quizzes backfill: public.quizzes already contains rows.';
  END IF;
END $$;

-- Create a published 'Quiz 1' for every class that has at least one question.
-- Classes with zero questions intentionally receive no quiz.
INSERT INTO public.quizzes (class_id, title, status)
SELECT DISTINCT q.class_id, 'Quiz 1', 'published'
FROM public.questions q;

-- Link every existing question to its class's Quiz 1 in creation order.
INSERT INTO public.quiz_questions (quiz_id, question_id, position)
SELECT
  qz.id,
  q.id,
  row_number() OVER (PARTITION BY q.class_id ORDER BY q.created_at ASC, q.id ASC)
FROM public.questions q
JOIN public.quizzes qz
  ON qz.class_id = q.class_id
 AND qz.title = 'Quiz 1';

-- Attach every existing submission to its question's class's Quiz 1.
UPDATE public.submissions s
SET quiz_id = qz.id
FROM public.questions q
JOIN public.quizzes qz
  ON qz.class_id = q.class_id
 AND qz.title = 'Quiz 1'
WHERE s.question_id = q.id;

-- -----------------------------------------------------------------------------
-- 6. Self-check and NOT NULL enforcement on submissions.quiz_id
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  null_count bigint;
BEGIN
  SELECT count(*) INTO null_count
  FROM public.submissions
  WHERE quiz_id IS NULL;

  IF null_count > 0 THEN
    RAISE EXCEPTION 'Backfill self-check failed: % submission(s) still have NULL quiz_id.', null_count;
  END IF;
END $$;

ALTER TABLE public.submissions
  ALTER COLUMN quiz_id SET NOT NULL;

-- -----------------------------------------------------------------------------
-- 7. Replace UNIQUE (question_id, student_id) with UNIQUE (student_id, quiz_id, question_id)
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  legacy_con_name text;
BEGIN
  SELECT c.conname INTO legacy_con_name
  FROM pg_constraint c
  WHERE c.conrelid = 'public.submissions'::regclass
    AND c.contype = 'u'
    AND (
      SELECT array_agg(a.attname::text ORDER BY a.attname)
      FROM unnest(c.conkey) AS k(attnum)
      JOIN pg_attribute a
        ON a.attrelid = c.conrelid
       AND a.attnum = k.attnum
    ) = ARRAY['question_id', 'student_id'];

  IF legacy_con_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.submissions DROP CONSTRAINT %I', legacy_con_name);
  END IF;
END $$;

ALTER TABLE public.submissions
  ADD CONSTRAINT uq_submissions_student_quiz_question
  UNIQUE (student_id, quiz_id, question_id);

-- -----------------------------------------------------------------------------
-- 8. Row Level Security (defense-in-depth safety net)
-- -----------------------------------------------------------------------------
-- RLS is a safety net only; the backend service-role client with explicit
-- application-layer ownership and enrollment checks is the real enforcement.
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.quizzes IS
  'RLS is a defense-in-depth safety net; the backend service-role client with application-layer authorization is the real enforcement.';

CREATE POLICY "Teachers can manage quizzes in own classes"
  ON public.quizzes
  FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM public.classes c
      WHERE c.id = quizzes.class_id
        AND c.teacher_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.classes c
      WHERE c.id = quizzes.class_id
        AND c.teacher_id = auth.uid()
    )
  );

CREATE POLICY "Enrolled students can select published or closed quizzes"
  ON public.quizzes
  FOR SELECT
  USING (
    status IN ('published', 'closed')
    AND EXISTS (
      SELECT 1
      FROM public.class_enrollments ce
      WHERE ce.class_id = quizzes.class_id
        AND ce.student_id = auth.uid()
    )
  );

ALTER TABLE public.quiz_questions ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.quiz_questions IS
  'RLS is a defense-in-depth safety net; the backend service-role client with application-layer authorization is the real enforcement.';

CREATE POLICY "Teachers can manage quiz_questions in own classes"
  ON public.quiz_questions
  FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM public.quizzes qz
      JOIN public.classes c ON c.id = qz.class_id
      WHERE qz.id = quiz_questions.quiz_id
        AND c.teacher_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.quizzes qz
      JOIN public.classes c ON c.id = qz.class_id
      WHERE qz.id = quiz_questions.quiz_id
        AND c.teacher_id = auth.uid()
    )
  );

CREATE POLICY "Enrolled students can select quiz_questions of visible quizzes"
  ON public.quiz_questions
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.quizzes qz
      JOIN public.class_enrollments ce ON ce.class_id = qz.class_id
      WHERE qz.id = quiz_questions.quiz_id
        AND qz.status IN ('published', 'closed')
        AND ce.student_id = auth.uid()
    )
  );

-- Explicit table grants for PostgREST roles (required when default privileges
-- do not automatically grant access to newly created tables).
GRANT ALL ON TABLE public.quizzes TO service_role;
GRANT ALL ON TABLE public.quiz_questions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.quizzes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.quiz_questions TO authenticated;

COMMIT;
