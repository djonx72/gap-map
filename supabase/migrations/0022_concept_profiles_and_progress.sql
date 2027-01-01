-- Concept-keyed rolling profile fields and durable trajectory snapshots.
BEGIN;

ALTER TABLE public.student_profiles
  ADD COLUMN IF NOT EXISTS concept_id uuid REFERENCES public.concepts(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS confidence numeric(3,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_attempt_at timestamptz;

ALTER TABLE public.analysis_jobs
  ADD COLUMN IF NOT EXISTS provider_failures integer NOT NULL DEFAULT 0
    CHECK (provider_failures >= 0);

-- Backfill only labels that resolve to exactly one shared concept. Ambiguous
-- or teacher-created labels are left intact for a later reviewed mapping.
WITH matches AS (
  SELECT p.id AS profile_id, min(c.id::text)::uuid AS concept_id
  FROM public.student_profiles p
  JOIN public.concepts c
    ON lower(btrim(c.subject)) = lower(btrim(p.subject))
   AND lower(btrim(c.name)) = lower(btrim(p.topic))
   AND c.school_id IS NULL
  GROUP BY p.id
  HAVING count(*) = 1
)
UPDATE public.student_profiles p
SET concept_id = m.concept_id,
    confidence = least(1.0, greatest(0, p.attempt_count)::numeric / 3.0),
    last_attempt_at = coalesce(p.updated_at, now())
FROM matches m
WHERE p.id = m.profile_id AND p.concept_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_student_profiles_student_concept
  ON public.student_profiles (student_id, concept_id)
  WHERE concept_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.concept_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  concept_id uuid NOT NULL REFERENCES public.concepts(id) ON DELETE CASCADE,
  score numeric(5,4) NOT NULL CHECK (score >= 0 AND score <= 1),
  attempts integer NOT NULL CHECK (attempts >= 0),
  source text NOT NULL CHECK (source IN ('quiz', 'practice', 'diagnostic')),
  source_event_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL,
  quiz_id uuid REFERENCES public.quizzes(id) ON DELETE SET NULL,
  attempt_number integer,
  UNIQUE (source, source_event_id)
);

CREATE INDEX IF NOT EXISTS idx_concept_progress_student_concept_time
  ON public.concept_progress (student_id, concept_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_concept_progress_quiz
  ON public.concept_progress (quiz_id, student_id, concept_id);

ALTER TABLE public.concept_progress ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE public.concept_progress TO service_role;

COMMIT;
