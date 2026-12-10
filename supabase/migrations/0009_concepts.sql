-- =============================================================================
-- GapMap — 0009_concepts.sql
-- =============================================================================
-- Prerequisites: 0001_initial_schema.sql, 0002_rls_policies.sql,
--                0003_ai_analyses_unique_constraint.sql,
--                0004_phase1_completion_fields.sql, 0005_quizzes.sql,
--                0006_analysis_jobs.sql, 0007_table_grants.sql,
--                0008_revoke_excess_grants.sql
--
-- Introduces the controlled concept graph and subject alias resolution layer:
--   1. `public.concepts` — hierarchical subject concepts (parent -> child)
--   2. `public.concept_prerequisites` — directed prerequisite edges (supports
--      both intra-subject and cross-subject prerequisites)
--   3. `public.subject_aliases` — normalised free-text subject alias mapping
--      to canonical `concepts.subject` values, seeded with baseline aliases
--   4. Optional concept linkage columns on `public.ai_analyses` (`concept_id`,
--      `concept_flagged`, `suggested_concept`) and `public.questions`
--      (`concept_id`), with indexes
--   5. Service-role-only RLS (zero policies) and explicit `GRANT ALL` to
--      `service_role` on all three new tables
--
-- After applying this migration, apply `supabase/seeds/concepts_seed.sql`
-- (DRAFT concept graph seed) to populate `public.concepts` and
-- `public.concept_prerequisites`.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. concepts
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.concepts (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  subject     text        NOT NULL,
  name        text        NOT NULL,
  description text,
  parent_id   uuid        REFERENCES public.concepts(id) ON DELETE SET NULL,
  grade_band  text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (subject, name)
);

CREATE INDEX IF NOT EXISTS idx_concepts_subject
  ON public.concepts (subject);

CREATE INDEX IF NOT EXISTS idx_concepts_parent_id
  ON public.concepts (parent_id);

-- -----------------------------------------------------------------------------
-- 2. concept_prerequisites
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.concept_prerequisites (
  concept_id      uuid NOT NULL REFERENCES public.concepts(id) ON DELETE CASCADE,
  prerequisite_id uuid NOT NULL REFERENCES public.concepts(id) ON DELETE CASCADE,
  PRIMARY KEY (concept_id, prerequisite_id),
  CHECK (concept_id <> prerequisite_id)
);

CREATE INDEX IF NOT EXISTS idx_concept_prerequisites_prerequisite_id
  ON public.concept_prerequisites (prerequisite_id);

-- -----------------------------------------------------------------------------
-- 3. subject_aliases
-- -----------------------------------------------------------------------------
-- `alias` is always stored normalised: lowercase, trimmed, internal whitespace
-- collapsed to single spaces. `concept_subject` must equal `concepts.subject`
-- exactly.
CREATE TABLE IF NOT EXISTS public.subject_aliases (
  alias           text PRIMARY KEY
                  CHECK (
                    alias <> ''
                    AND alias = lower(btrim(regexp_replace(alias, '\s+', ' ', 'g')))
                  ),
  concept_subject text NOT NULL
);

INSERT INTO public.subject_aliases (alias, concept_subject)
VALUES
  ('mathematics', 'Mathematics'),
  ('maths', 'Mathematics'),
  ('math', 'Mathematics'),
  ('core mathematics', 'Mathematics'),
  ('integrated science', 'Integrated Science'),
  ('science', 'Integrated Science'),
  ('general science', 'Integrated Science')
ON CONFLICT (alias) DO UPDATE
  SET concept_subject = EXCLUDED.concept_subject;

-- -----------------------------------------------------------------------------
-- 4. Concept linkage columns on ai_analyses and questions
-- -----------------------------------------------------------------------------
ALTER TABLE public.ai_analyses
  ADD COLUMN IF NOT EXISTS concept_id        uuid    REFERENCES public.concepts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS concept_flagged   boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS suggested_concept text;

CREATE INDEX IF NOT EXISTS idx_ai_analyses_concept_id
  ON public.ai_analyses (concept_id);

ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS concept_id uuid REFERENCES public.concepts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_questions_concept_id
  ON public.questions (concept_id);

-- -----------------------------------------------------------------------------
-- 5. Row Level Security — service-role only (zero policies) + explicit grants
-- -----------------------------------------------------------------------------
ALTER TABLE public.concepts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.concept_prerequisites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subject_aliases ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.concepts IS
  'Controlled concept graph nodes. RLS is enabled with zero policies by design; all reads and writes go through the backend service_role client.';

COMMENT ON TABLE public.concept_prerequisites IS
  'Directed prerequisite edges between concepts. RLS is enabled with zero policies by design; accessed exclusively via service_role.';

COMMENT ON TABLE public.subject_aliases IS
  'Normalised free-text subject aliases mapping to canonical concepts.subject values. RLS is enabled with zero policies by design; accessed exclusively via service_role.';

GRANT ALL ON TABLE public.concepts TO service_role;
GRANT ALL ON TABLE public.concept_prerequisites TO service_role;
GRANT ALL ON TABLE public.subject_aliases TO service_role;

COMMIT;
