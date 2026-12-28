-- Canonicalize subject spelling and retain every concept row/ID.
BEGIN;

INSERT INTO public.subject_aliases (alias, concept_subject)
VALUES
  ('english', 'English Language'),
  ('english language', 'English Language'),
  ('eng', 'English Language'),
  ('religious and moral education', 'Religious and Moral Education'),
  ('religious moral education', 'Religious and Moral Education'),
  ('rme', 'Religious and Moral Education'),
  ('r.m.e.', 'Religious and Moral Education'),
  ('social studies', 'Social Studies'),
  ('computing', 'Computing'),
  ('computer studies', 'Computing'),
  ('ict', 'Computing'),
  ('creative arts', 'Creative Arts'),
  ('career technology', 'Career Technology'),
  ('career tech', 'Career Technology'),
  ('basic design and technology', 'Career Technology'),
  ('bdt', 'Career Technology'),
  ('french', 'French'),
  ('ghanaian language', 'Ghanaian Language'),
  ('ghanaian languages', 'Ghanaian Language'),
  ('mathematics', 'Mathematics'),
  ('maths', 'Mathematics'),
  ('math', 'Mathematics'),
  ('core mathematics', 'Mathematics'),
  ('integrated science', 'Integrated Science'),
  ('science', 'Integrated Science'),
  ('general science', 'Integrated Science')
ON CONFLICT (alias) DO UPDATE
SET concept_subject = EXCLUDED.concept_subject;

-- Keep a durable report of same-name rows that cannot be renamed because the
-- canonical subject already contains a concept with that name. No concepts
-- are deleted or recreated, so all existing concept IDs and item references stay intact.
CREATE TABLE IF NOT EXISTS public.subject_concept_migration_collisions (
  concept_id uuid PRIMARY KEY,
  existing_concept_id uuid NOT NULL,
  old_subject text NOT NULL,
  canonical_subject text NOT NULL,
  concept_name text NOT NULL,
  detected_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.subject_concept_migration_collisions ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE public.subject_concept_migration_collisions TO service_role;

WITH normalized_concepts AS (
  SELECT
    c.id AS concept_id,
    c.subject AS old_subject,
    c.name AS concept_name,
    a.concept_subject AS canonical_subject
  FROM public.concepts c
  JOIN public.subject_aliases a
    ON a.alias = lower(btrim(regexp_replace(c.subject, '\s+', ' ', 'g')))
  WHERE c.subject <> a.concept_subject
)
INSERT INTO public.subject_concept_migration_collisions
  (concept_id, existing_concept_id, old_subject, canonical_subject, concept_name)
SELECT candidate.concept_id, existing.id, candidate.old_subject,
       candidate.canonical_subject, candidate.concept_name
FROM normalized_concepts candidate
JOIN public.concepts existing
  ON existing.subject = candidate.canonical_subject
 AND existing.name = candidate.concept_name
 AND existing.id <> candidate.concept_id
ON CONFLICT (concept_id) DO UPDATE SET
  existing_concept_id = EXCLUDED.existing_concept_id,
  old_subject = EXCLUDED.old_subject,
  canonical_subject = EXCLUDED.canonical_subject,
  concept_name = EXCLUDED.concept_name,
  detected_at = now();

-- Rename non-colliding concepts in place; IDs and prerequisite/item FKs remain stable.
UPDATE public.concepts c
SET subject = a.concept_subject
FROM public.subject_aliases a
WHERE a.alias = lower(btrim(regexp_replace(c.subject, '\s+', ' ', 'g')))
  AND c.subject <> a.concept_subject
  AND NOT EXISTS (
    SELECT 1 FROM public.concepts existing
    WHERE existing.subject = a.concept_subject
      AND existing.name = c.name
      AND existing.id <> c.id
  );

-- Normalize existing class subjects through the same alias table.
UPDATE public.classes c
SET subject = a.concept_subject
FROM public.subject_aliases a
WHERE a.alias = lower(btrim(regexp_replace(c.subject, '\s+', ' ', 'g')))
  AND c.subject <> a.concept_subject;

COMMIT;
