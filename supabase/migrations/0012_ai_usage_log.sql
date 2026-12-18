-- =============================================================================
-- GapMap — 0012_ai_usage_log.sql
-- =============================================================================
-- Prerequisites: 0001_initial_schema.sql through 0011_soft_delete.sql
--
-- Stores operational telemetry for every AI provider call passing through
-- backend/ai/guard/.
--
-- Privacy: NEVER stores prompts, responses, student names, emails, answers,
-- or student IDs. RLS is enabled with zero policies; all writes go through
-- the backend service_role client.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.ai_usage_log (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at        timestamptz NOT NULL DEFAULT now(),
  feature           text        NOT NULL,
  provider          text,
  model             text,
  priority          text,
  outcome           text        CHECK (
    outcome IN ('ok', 'error', 'timeout', 'blocked_busy', 'blocked_open', 'blocked_config')
  ),
  http_status       int,
  latency_ms        int,
  attempts          int,
  prompt_tokens     int,
  completion_tokens int,
  thinking_tokens   int,
  class_id          uuid,
  school_id         uuid
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_log_created_at
  ON public.ai_usage_log (created_at);

CREATE INDEX IF NOT EXISTS idx_ai_usage_log_feature_created_at
  ON public.ai_usage_log (feature, created_at);

ALTER TABLE public.ai_usage_log ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.ai_usage_log IS
  'Operational AI provider call telemetry (no content, names, answers, or student IDs). RLS is enabled with zero policies by design; writes use the backend service_role client.';

GRANT ALL ON TABLE public.ai_usage_log TO service_role;

COMMIT;
