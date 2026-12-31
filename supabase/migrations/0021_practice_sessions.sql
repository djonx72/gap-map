-- Targeted student practice sessions and immutable answer evidence.
CREATE TABLE IF NOT EXISTS public.practice_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  concept_id uuid NOT NULL REFERENCES public.concepts(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'finished')),
  item_ids jsonb NOT NULL,
  current_index int NOT NULL DEFAULT 0,
  profile_before jsonb,
  profile_after jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.practice_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.practice_sessions(id) ON DELETE CASCADE,
  step_order int NOT NULL,
  item_id uuid NOT NULL REFERENCES public.concept_items(id),
  answer text,
  verdict text NOT NULL CHECK (verdict IN ('correct', 'incorrect', 'ungraded')),
  hint_used boolean NOT NULL DEFAULT false,
  answered_at timestamptz,
  UNIQUE (session_id, step_order)
);

CREATE INDEX IF NOT EXISTS idx_practice_sessions_student_started
  ON public.practice_sessions (student_id, started_at);
CREATE INDEX IF NOT EXISTS idx_practice_answers_session_step
  ON public.practice_answers (session_id, step_order);

ALTER TABLE public.practice_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.practice_answers ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.practice_sessions TO service_role;
GRANT ALL ON public.practice_answers TO service_role;
