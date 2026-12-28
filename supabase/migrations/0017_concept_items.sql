-- 0017_concept_items.sql
-- Verified AI item pool for diagnostics and practice.
-- Only status = 'active' AND verified = true items are ever served to students.

CREATE TABLE IF NOT EXISTS public.concept_items (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  concept_id       uuid        NOT NULL REFERENCES public.concepts(id) ON DELETE CASCADE,
  type             text        NOT NULL CHECK (type IN ('mcq', 'short')),
  difficulty       text        NOT NULL CHECK (difficulty IN ('easy', 'medium')),
  content          text        NOT NULL,
  options          jsonb,
  correct_answer   text        NOT NULL,
  accepted_answers jsonb       NOT NULL,
  explanation      text,
  hint             text,
  status           text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'flagged', 'retired')),
  verified         boolean     NOT NULL DEFAULT false,
  verification     jsonb,
  source           text        NOT NULL DEFAULT 'ai',
  model            text,
  prompt_version   text,
  times_served     int         NOT NULL DEFAULT 0,
  times_correct    int         NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_concept_items_lookup
  ON public.concept_items (concept_id, status, verified, difficulty);

CREATE TABLE IF NOT EXISTS public.concept_item_reports (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id    uuid        NOT NULL REFERENCES public.concept_items(id) ON DELETE CASCADE,
  student_id uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason     text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (item_id, student_id)
);

ALTER TABLE public.concept_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.concept_item_reports ENABLE ROW LEVEL SECURITY;

GRANT ALL ON public.concept_items TO service_role;
GRANT ALL ON public.concept_item_reports TO service_role;
