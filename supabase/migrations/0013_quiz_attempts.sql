-- =============================================================================
-- GapMap 0013: Quiz attempts and answer release settings
-- =============================================================================
-- Requires 0012_ai_usage_log.sql. Existing submissions become attempt 1.
-- Apply manually after reviewing the migration and deploying compatible code.
-- =============================================================================
BEGIN;

ALTER TABLE public.submissions
  ADD COLUMN attempt_number int NOT NULL DEFAULT 1 CHECK (attempt_number >= 1);

DO $$
DECLARE old_constraint text;
BEGIN
  SELECT c.conname INTO old_constraint
  FROM pg_constraint c
  WHERE c.conrelid = 'public.submissions'::regclass AND c.contype = 'u'
    AND (SELECT array_agg(a.attname::text ORDER BY a.attname)
         FROM unnest(c.conkey) AS k(attnum)
         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum)
        = ARRAY['question_id', 'quiz_id', 'student_id'];
  IF old_constraint IS NULL THEN
    RAISE EXCEPTION 'Expected submissions student/quiz/question unique constraint';
  END IF;
  EXECUTE format('ALTER TABLE public.submissions DROP CONSTRAINT %I', old_constraint);
END $$;

ALTER TABLE public.submissions
  ADD CONSTRAINT uq_submissions_student_quiz_attempt_question
  UNIQUE (student_id, quiz_id, attempt_number, question_id);
CREATE INDEX idx_submissions_quiz_student_attempt
  ON public.submissions (quiz_id, student_id, attempt_number);

ALTER TABLE public.quizzes
  ADD COLUMN max_attempts int NOT NULL DEFAULT 1 CHECK (max_attempts BETWEEN 1 AND 10),
  ADD COLUMN show_correct_after text NOT NULL DEFAULT 'closed'
    CHECK (show_correct_after IN ('never', 'submitted', 'closed'));

COMMIT;
