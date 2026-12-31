-- Teacher decisions for AI-suggested concepts are scoped to one class.
BEGIN;

CREATE TABLE IF NOT EXISTS public.concept_suggestion_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id uuid NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  subject text NOT NULL,
  class_level text,
  suggestion_key text NOT NULL,
  suggestion_label text NOT NULL,
  status text NOT NULL CHECK (status IN ('approved', 'merged', 'dismissed')),
  concept_id uuid REFERENCES public.concepts(id) ON DELETE RESTRICT,
  reviewed_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (class_id, suggestion_key),
  CHECK (
    (status = 'dismissed' AND concept_id IS NULL)
    OR (status IN ('approved', 'merged') AND concept_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_concept_suggestion_reviews_school
  ON public.concept_suggestion_reviews (school_id, class_id, status);

ALTER TABLE public.concept_suggestion_reviews ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE public.concept_suggestion_reviews TO service_role;

COMMIT;
