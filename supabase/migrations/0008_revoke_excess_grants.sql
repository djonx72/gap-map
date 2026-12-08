-- =============================================================================
-- GapMap — 0008_revoke_excess_grants.sql
-- =============================================================================
-- Prerequisites: 0005_quizzes.sql, 0007_table_grants.sql
--
-- Reason:
--   Browser roles (`anon`, `authenticated`) may only read their own `profiles`
--   row; everything else goes through the Express backend using `service_role`.
--   This migration revokes any excess table privileges from `anon` and
--   `authenticated` (including default privileges for future tables), keeps
--   only `SELECT` on `public.profiles` for `authenticated`, and drops the
--   unused profile self-update policy as defense-in-depth.
-- =============================================================================

BEGIN;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;

-- Inert today (authenticated has no UPDATE on profiles). Dropped so a future
-- careless GRANT cannot let users edit their own role or school_id.
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;

COMMIT;
