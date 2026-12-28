-- =============================================================================
-- GapMap — 0014_class_summary_attempt_mode.sql
-- =============================================================================
-- Prerequisites: 0010_class_summaries.sql, 0012_ai_usage_log.sql,
--                0013_quiz_attempts.sql
--
-- Adds `attempt_mode` to `public.class_summaries` so saved reports and stale
-- detection are scoped per (class_id, quiz_id, group_by, attempt_mode).
-- =============================================================================

BEGIN;

ALTER TABLE public.class_summaries
  ADD COLUMN IF NOT EXISTS attempt_mode text NOT NULL DEFAULT 'latest'
    CHECK (attempt_mode IN ('latest', 'first', 'best'));

DROP INDEX IF EXISTS public.idx_class_summaries_scope_generated_at;

CREATE INDEX idx_class_summaries_scope_generated_at
  ON public.class_summaries (class_id, quiz_id, group_by, attempt_mode, generated_at DESC);

COMMIT;
