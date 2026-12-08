-- =============================================================================
-- GapMap — 0003_ai_analyses_unique_constraint.sql
-- =============================================================================
-- Prerequisites: 0001_initial_schema.sql, 0002_rls_policies.sql
--
-- Enforces a 1-to-1 relationship between submissions and ai_analyses at the
-- database level so duplicate analyses for the same submission are impossible.
--
-- If any historical duplicate rows exist for the same submission_id, keeps the
-- most recently created usable row (preferring confidence_score > 0) before
-- adding the UNIQUE constraint.
-- =============================================================================

DELETE FROM public.ai_analyses a
USING public.ai_analyses b
WHERE a.submission_id = b.submission_id
  AND a.id <> b.id
  AND (
    (COALESCE(a.confidence_score, 0) < COALESCE(b.confidence_score, 0))
    OR (
      COALESCE(a.confidence_score, 0) = COALESCE(b.confidence_score, 0)
      AND (a.created_at < b.created_at OR (a.created_at = b.created_at AND a.id < b.id))
    )
  );

ALTER TABLE public.ai_analyses
  ADD CONSTRAINT uq_ai_analyses_submission_id UNIQUE (submission_id);
