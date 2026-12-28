# GapMap Database Seeds

> **DRAFT — needs review by a practising teacher before pilot.**
> The concept graph in `concepts.data.json` / `concepts_seed.sql` is a working draft for Ghana Junior High School (JHS 1–3) Mathematics and Integrated Science. Do **not** present it as official NaCCA curriculum until a practising teacher has reviewed and approved it.

## Files

| File | Purpose |
| --- | --- |
| `concepts.data.json` | Source-of-truth DRAFT concept graph (subjects, aliases, parent → child hierarchy, grade bands, descriptions, and intra-/cross-subject prerequisite links). |
| `concepts_seed.sql` | Generated, idempotent PostgreSQL seed script produced from `concepts.data.json`. Never hard-codes UUIDs — all parent and prerequisite links resolve by `(subject, name)`. |

## Applying `concepts_seed.sql`

1. **Prerequisite:** Apply `supabase/migrations/0009_concepts.sql` and `supabase/migrations/0015_class_levels_and_school_concepts.sql` first.
2. Run `supabase/seeds/concepts_seed.sql` in the Supabase SQL Editor (or via `psql`).
3. **Safe to re-run:** The seed runs inside a single transaction and uses `ON CONFLICT` upserts (`DO UPDATE` for alias targets, descriptions, and grade bands; `DO NOTHING` for existing prerequisite edges). Re-running it will not create duplicates or break existing concept UUIDs referenced by `questions` or `ai_analyses`.

## Regenerating `concepts_seed.sql`

After editing `supabase/seeds/concepts.data.json`, regenerate the SQL file from the repository root:

```bash
node backend/scripts/buildConceptSeed.mjs
```

Then run `npm test` in `backend/` to verify data integrity (unique names per subject, valid parent/prerequisite references, acyclic prerequisite graph, valid alias targets, and generated SQL parity).
