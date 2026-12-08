-- =============================================================================
-- GapMap — 0006_analysis_jobs.sql
-- =============================================================================
-- Prerequisites: 0001_initial_schema.sql, 0002_rls_policies.sql,
--                0003_ai_analyses_unique_constraint.sql,
--                0004_phase1_completion_fields.sql, 0005_quizzes.sql
--
-- Introduces the `public.analysis_jobs` queue table for asynchronous AI quiz
-- analysis so POST /submissions/quiz responds 202 immediately without blocking
-- on sequential Gemini calls.
--
-- Runs as a single atomic transaction:
--   1. Creates `public.analysis_jobs` and composite index `(status, run_after)`
--   2. Enables Row Level Security with ZERO policies (service-role only)
--   3. Backfills jobs for all existing submissions:
--        - submissions WITHOUT an `ai_analyses` row -> 'pending'
--        - submissions WITH an `ai_analyses` row    -> 'done'
--   4. Non-destructive duplicate guard on `public.ai_analyses(submission_id)`:
--        - raises an exception listing the duplicate count if duplicates exist
--        - otherwise ensures UNIQUE (submission_id) is present
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. analysis_jobs queue table
-- -----------------------------------------------------------------------------
CREATE TABLE public.analysis_jobs (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id uuid        NOT NULL UNIQUE REFERENCES public.submissions(id) ON DELETE CASCADE,
  status        text        NOT NULL DEFAULT 'pending'
                            CHECK (status IN ('pending', 'processing', 'done', 'failed')),
  attempts      int         NOT NULL DEFAULT 0,
  last_error    text,
  locked_at     timestamptz,
  run_after     timestamptz NOT NULL DEFAULT now(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_analysis_jobs_status_run_after
  ON public.analysis_jobs (status, run_after);

-- -----------------------------------------------------------------------------
-- 2. Row Level Security — service-role only (zero policies by design)
-- -----------------------------------------------------------------------------
-- `analysis_jobs` is an internal backend worker queue containing job state,
-- retry timing, and sanitized error diagnostics. Neither students nor teachers
-- ever query it directly through PostgREST; all reads and writes go through the
-- backend's `service_role` client (which bypasses RLS). Enabling RLS with zero
-- policies guarantees deny-by-default for `anon` and `authenticated` roles.
ALTER TABLE public.analysis_jobs ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.analysis_jobs IS
  'Internal async AI analysis queue. RLS is enabled with zero policies by design so only the backend service_role client can read or mutate job rows.';

GRANT ALL ON TABLE public.analysis_jobs TO service_role;

-- -----------------------------------------------------------------------------
-- 3. Backfill existing submissions so GET /submissions/status/:quizId is uniform
-- -----------------------------------------------------------------------------
-- Existing submissions WITHOUT an ai_analyses row get a 'pending' job so the
-- worker can pick them up and analyse them.
INSERT INTO public.analysis_jobs (submission_id, status)
SELECT s.id, 'pending'
FROM public.submissions s
LEFT JOIN public.ai_analyses a ON a.submission_id = s.id
WHERE a.submission_id IS NULL
ON CONFLICT (submission_id) DO NOTHING;

-- Existing submissions WITH an ai_analyses row get a 'done' job.
INSERT INTO public.analysis_jobs (submission_id, status)
SELECT DISTINCT s.id, 'done'
FROM public.submissions s
JOIN public.ai_analyses a ON a.submission_id = s.id
ON CONFLICT (submission_id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 4. Duplicate guard + UNIQUE (submission_id) on public.ai_analyses
-- -----------------------------------------------------------------------------
-- Non-destructive guard: if any submission_id has multiple ai_analyses rows,
-- abort the transaction and report the count so the operator can decide how to
-- resolve them. Otherwise, ensure UNIQUE (submission_id) exists.
DO $$
DECLARE
  duplicate_submission_count bigint;
  has_unique_constraint      boolean;
BEGIN
  SELECT count(*) INTO duplicate_submission_count
  FROM (
    SELECT submission_id
    FROM public.ai_analyses
    GROUP BY submission_id
    HAVING count(*) > 1
  ) dupes;

  IF duplicate_submission_count > 0 THEN
    RAISE EXCEPTION
      'Aborting 0006_analysis_jobs: found % submission_id(s) with duplicate rows in public.ai_analyses. Resolve duplicates before adding UNIQUE (submission_id).',
      duplicate_submission_count;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM pg_constraint c
    WHERE c.conrelid = 'public.ai_analyses'::regclass
      AND c.contype = 'u'
      AND (
        SELECT array_agg(a.attname::text ORDER BY a.attname)
        FROM unnest(c.conkey) AS k(attnum)
        JOIN pg_attribute a
          ON a.attrelid = c.conrelid
         AND a.attnum = k.attnum
      ) = ARRAY['submission_id']
  ) INTO has_unique_constraint;

  IF NOT has_unique_constraint THEN
    ALTER TABLE public.ai_analyses
      ADD CONSTRAINT uq_ai_analyses_submission_id UNIQUE (submission_id);
  END IF;
END $$;

COMMIT;
