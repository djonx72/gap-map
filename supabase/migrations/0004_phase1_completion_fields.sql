-- =============================================================================
-- GapMap — 0004_phase1_completion_fields.sql
-- =============================================================================
-- Adds the final two Phase 1 PRD fields:
--   1. questions.explanation — optional teacher-provided explanation (PRD F2)
--   2. ai_analyses.next_step — AI-generated suggested next step for students (PRD F4/F6)
-- =============================================================================

ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS explanation text;

ALTER TABLE public.ai_analyses
  ADD COLUMN IF NOT EXISTS next_step text;
