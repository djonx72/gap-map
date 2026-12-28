-- 0016_question_generation_metadata.sql
-- Adds teacher-only AI generation metadata columns to public.questions.
-- Neither column is ever selected or returned by student-facing endpoints.

ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS ai_generated boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS generation_meta jsonb;
