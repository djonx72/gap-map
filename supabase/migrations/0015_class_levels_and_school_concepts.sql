-- Add level-aware classes and school-owned concepts without changing the
-- existing global concept seed.
BEGIN;

ALTER TABLE public.classes
  ADD COLUMN IF NOT EXISTS class_level text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'classes_class_level_check'
      AND conrelid = 'public.classes'::regclass
  ) THEN
    ALTER TABLE public.classes
      ADD CONSTRAINT classes_class_level_check CHECK (
        class_level IS NULL OR class_level IN (
          'primary_1', 'primary_2', 'primary_3', 'primary_4', 'primary_5', 'primary_6',
          'jhs_1', 'jhs_2', 'jhs_3'
        )
      );
  END IF;
END $$;

-- Backfill legacy/demo classes when their class name clearly states a level.
-- Anything ambiguous stays NULL and remains usable.
UPDATE public.classes
SET class_level = 'primary_' || (regexp_match(name, '(?i)Primary[[:space:]]*([1-6])([^0-9]|$)'))[1]
WHERE class_level IS NULL
  AND name ~* 'Primary[[:space:]]*[1-6]([^0-9]|$)';

UPDATE public.classes
SET class_level = 'jhs_' || (regexp_match(name, '(?i)JHS[[:space:]]*([1-3])([^0-9]|$)'))[1]
WHERE class_level IS NULL
  AND name ~* 'JHS[[:space:]]*[1-3]([^0-9]|$)';

ALTER TABLE public.concepts
  ADD COLUMN IF NOT EXISTS class_levels text[],
  ADD COLUMN IF NOT EXISTS school_id uuid REFERENCES public.schools(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

-- Existing seed concepts are JHS curriculum concepts. Keep their availability
-- across all JHS years until a reviewed curriculum import gives narrower ranges.
UPDATE public.concepts
SET class_levels = ARRAY['jhs_1', 'jhs_2', 'jhs_3']
WHERE class_levels IS NULL;

ALTER TABLE public.concepts
  DROP CONSTRAINT IF EXISTS concepts_subject_name_key;

CREATE UNIQUE INDEX IF NOT EXISTS concepts_global_subject_name_key
  ON public.concepts (subject, name) WHERE school_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS concepts_school_subject_name_key
  ON public.concepts (school_id, subject, name) WHERE school_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_concepts_school_subject
  ON public.concepts (school_id, subject);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'concepts_class_levels_check'
      AND conrelid = 'public.concepts'::regclass
  ) THEN
    ALTER TABLE public.concepts
      ADD CONSTRAINT concepts_class_levels_check CHECK (
        class_levels IS NULL OR class_levels <@ ARRAY[
          'primary_1', 'primary_2', 'primary_3', 'primary_4', 'primary_5', 'primary_6',
          'jhs_1', 'jhs_2', 'jhs_3'
        ]::text[]
      );
  END IF;
END $$;

COMMENT ON COLUMN public.classes.class_level IS
  'Curriculum level for this class. NULL keeps legacy/demo classes usable until a teacher sets it.';
COMMENT ON COLUMN public.concepts.school_id IS
  'NULL for shared curriculum concepts; set for teacher-created concepts scoped to one school.';
COMMENT ON COLUMN public.concepts.class_levels IS
  'Levels where this concept applies. NULL means all levels; seeded JHS concepts are available in JHS 1–3.';

COMMIT;
