-- =============================================================================
-- GapMap — 0010_class_summaries.sql
-- =============================================================================
-- Prerequisites: 0001_initial_schema.sql, 0002_rls_policies.sql,
--                0003_ai_analyses_unique_constraint.sql,
--                0004_phase1_completion_fields.sql, 0005_quizzes.sql,
--                0006_analysis_jobs.sql, 0007_table_grants.sql,
--                0008_revoke_excess_grants.sql, 0009_concepts.sql
--
-- Persists teacher class AI gap reports (and deterministic fallbacks) per
-- (class_id, quiz_id, group_by) scope so teachers can view cached reports
-- without re-calling Gemini, detect staleness when new analyses arrive, and
-- preserve report history.
--
-- Privacy: `content` stores anonymous check-in label -> student_id mappings
-- (never student names, emails, or raw answers). Current names are resolved
-- at read time for the owning teacher only.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.class_summaries (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id              uuid        NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  quiz_id               uuid        REFERENCES public.quizzes(id) ON DELETE CASCADE,
  group_by              text        NOT NULL CHECK (group_by IN ('topic', 'concept')),
  content               jsonb       NOT NULL,
  status                text        NOT NULL CHECK (status IN ('ready', 'fallback')),
  source_analysed_count int         NOT NULL,
  model                 text,
  generated_by          uuid        REFERENCES public.profiles(id) ON DELETE SET NULL,
  generated_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_class_summaries_scope_generated_at
  ON public.class_summaries (class_id, quiz_id, group_by, generated_at DESC);

ALTER TABLE public.class_summaries ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.class_summaries IS
  'Persisted teacher class gap reports per (class_id, quiz_id, group_by) scope. RLS is enabled with zero policies by design; all reads and writes go through the backend service_role client.';

GRANT ALL ON TABLE public.class_summaries TO service_role;

COMMIT;
