-- 0020_diagnostic_sessions.sql
-- Adds quizzes.followups_enabled and diagnostic_sessions / diagnostic_steps tables.

ALTER TABLE public.quizzes
  ADD COLUMN IF NOT EXISTS followups_enabled boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS public.diagnostic_sessions (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id          uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  quiz_id             uuid        NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  attempt_number      int         NOT NULL DEFAULT 1,
  origin_concept_id   uuid        NOT NULL REFERENCES public.concepts(id) ON DELETE CASCADE,
  status              text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'finished', 'abandoned')),
  state               jsonb       NOT NULL,
  conclusion          jsonb,
  resolved_concept_id uuid        REFERENCES public.concepts(id) ON DELETE SET NULL,
  question_count      int         NOT NULL DEFAULT 0,
  created_at          timestamptz NOT NULL DEFAULT now(),
  finished_at         timestamptz,
  UNIQUE (student_id, quiz_id, attempt_number, origin_concept_id)
);

CREATE INDEX IF NOT EXISTS idx_diagnostic_sessions_student_created
  ON public.diagnostic_sessions (student_id, created_at);
CREATE INDEX IF NOT EXISTS idx_diagnostic_sessions_quiz_student
  ON public.diagnostic_sessions (quiz_id, student_id);

CREATE TABLE IF NOT EXISTS public.diagnostic_steps (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id     uuid        NOT NULL REFERENCES public.diagnostic_sessions(id) ON DELETE CASCADE,
  step_order     int         NOT NULL,
  concept_id     uuid        NOT NULL REFERENCES public.concepts(id) ON DELETE CASCADE,
  item_id        uuid        REFERENCES public.concept_items(id) ON DELETE SET NULL,
  question       jsonb       NOT NULL,
  student_answer text,
  verdict        text        CHECK (verdict IN ('correct', 'incorrect', 'ungraded')),
  answered_at    timestamptz,
  UNIQUE (session_id, step_order)
);

CREATE INDEX IF NOT EXISTS idx_diagnostic_steps_session
  ON public.diagnostic_steps (session_id, step_order);

ALTER TABLE public.diagnostic_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.diagnostic_steps ENABLE ROW LEVEL SECURITY;

GRANT ALL ON public.diagnostic_sessions TO service_role;
GRANT ALL ON public.diagnostic_steps TO service_role;
