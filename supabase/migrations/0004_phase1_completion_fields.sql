-- =============================================================================
-- GapMap — 0004_phase1_completion_fields.sql
-- =============================================================================
-- Prerequisites: 0001_initial_schema.sql, 0002_rls_policies.sql,
--                0003_ai_analyses_unique_constraint.sql
--
-- Adds the final two Phase 1 PRD fields:
--   1. questions.explanation — optional teacher-provided explanation (PRD F2)
--   2. ai_analyses.next_step — AI-generated suggested next step for students (PRD F4/F6)
-- =============================================================================

ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS explanation text;

ALTER TABLE public.ai_analyses
  ADD COLUMN IF NOT EXISTS next_step text;
