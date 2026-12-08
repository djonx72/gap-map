-- =============================================================================
-- GapMap — 0001_initial_schema.sql
-- =============================================================================
-- Prerequisites: None (must be applied first on an empty database).
--
-- Baseline schema capturing the current live Supabase database state built
-- incrementally across Chunks 2, 3, 4, and the schools/multi-tenancy work.
--
-- Tables are created in dependency order:
--   1. schools
--   2. profiles
--   3. classes
--   4. class_enrollments
--   5. questions
--   6. submissions
--   7. ai_analyses
--   8. student_profiles
--
-- Run 0002_rls_policies.sql immediately after this file.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. schools
-- -----------------------------------------------------------------------------
CREATE TABLE public.schools (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  school_name text        NOT NULL,
  school_code text        NOT NULL UNIQUE,
  is_active   boolean     NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 2. profiles
-- -----------------------------------------------------------------------------
CREATE TABLE public.profiles (
  id          uuid        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name   text        NOT NULL,
  role        text        NOT NULL CHECK (role IN ('teacher', 'student', 'admin')),
  -- Denormalized copy of the real school's name, populated at signup.
  school_name text,
  school_id   uuid        REFERENCES public.schools(id),
  created_at  timestamptz DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 3. classes
-- -----------------------------------------------------------------------------
CREATE TABLE public.classes (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text        NOT NULL,
  subject     text        NOT NULL,
  teacher_id  uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  class_code  text        NOT NULL UNIQUE,
  school_id   uuid        REFERENCES public.schools(id),
  created_at  timestamptz DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 4. class_enrollments
-- -----------------------------------------------------------------------------
CREATE TABLE public.class_enrollments (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id    uuid        NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  student_id  uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  joined_at   timestamptz DEFAULT now(),
  UNIQUE (class_id, student_id)
);

-- -----------------------------------------------------------------------------
-- 5. questions
-- -----------------------------------------------------------------------------
CREATE TABLE public.questions (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id       uuid        NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
  teacher_id     uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  topic          text        NOT NULL,
  type           text        NOT NULL CHECK (type IN ('mcq', 'short', 'long', 'math')),
  difficulty     text        NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  content        text        NOT NULL,
  correct_answer text        NOT NULL,
  -- Only populated when type = 'mcq'.
  options        jsonb,
  created_at     timestamptz DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 6. submissions
-- -----------------------------------------------------------------------------
CREATE TABLE public.submissions (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id    uuid        NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  student_id     uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  answer_content text        NOT NULL,
  submitted_at   timestamptz DEFAULT now(),
  UNIQUE (question_id, student_id)
);

-- -----------------------------------------------------------------------------
-- 7. ai_analyses
-- -----------------------------------------------------------------------------
CREATE TABLE public.ai_analyses (
  id               uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id    uuid          NOT NULL REFERENCES public.submissions(id) ON DELETE CASCADE,
  is_correct       boolean       NOT NULL,
  root_gap         text,
  explanation      text,
  teacher_report   text,
  confidence_score numeric(3, 2) CHECK (confidence_score >= 0 AND confidence_score <= 1),
  created_at       timestamptz   DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 8. student_profiles
-- -----------------------------------------------------------------------------
CREATE TABLE public.student_profiles (
  id             uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id     uuid          NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject        text          NOT NULL,
  topic          text          NOT NULL,
  strength_score numeric(3, 2) DEFAULT 0,
  gap_score      numeric(3, 2) DEFAULT 0,
  attempt_count  integer       DEFAULT 0,
  updated_at     timestamptz   DEFAULT now(),
  UNIQUE (student_id, subject, topic)
);

-- =============================================================================
-- Indexes
-- =============================================================================
-- Indexes on every foreign key column (profiles.id is already indexed as a PK),
-- plus explicit lookup indexes on schools.school_code and classes.class_code.

-- schools
CREATE INDEX idx_schools_school_code ON public.schools (school_code);

-- profiles
CREATE INDEX idx_profiles_school_id ON public.profiles (school_id);

-- classes
CREATE INDEX idx_classes_teacher_id ON public.classes (teacher_id);
CREATE INDEX idx_classes_school_id  ON public.classes (school_id);
CREATE INDEX idx_classes_class_code ON public.classes (class_code);

-- class_enrollments
CREATE INDEX idx_class_enrollments_class_id   ON public.class_enrollments (class_id);
CREATE INDEX idx_class_enrollments_student_id ON public.class_enrollments (student_id);

-- questions
CREATE INDEX idx_questions_class_id   ON public.questions (class_id);
CREATE INDEX idx_questions_teacher_id ON public.questions (teacher_id);

-- submissions
CREATE INDEX idx_submissions_question_id ON public.submissions (question_id);
CREATE INDEX idx_submissions_student_id  ON public.submissions (student_id);

-- ai_analyses
CREATE INDEX idx_ai_analyses_submission_id ON public.ai_analyses (submission_id);

-- student_profiles
CREATE INDEX idx_student_profiles_student_id ON public.student_profiles (student_id);
