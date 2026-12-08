-- =============================================================================
-- GapMap — 0007_table_grants.sql
-- =============================================================================
-- Prerequisites: 0001_initial_schema.sql, 0002_rls_policies.sql,
--                0003_ai_analyses_unique_constraint.sql,
--                0004_phase1_completion_fields.sql, 0005_quizzes.sql,
--                0006_analysis_jobs.sql
--
-- Why this migration exists:
--   Supabase projects may not auto-grant SQL privileges on newly created tables
--   (especially when migrations are applied via the SQL Editor or under a role
--   without matching default privileges). Without explicit GRANTs, PostgREST
--   requests fail with "permission denied for table ..." even for service_role
--   or when RLS policies exist.
--
-- Derived privilege matrix (audited from client/src):
--   - service_role:  ALL on all tables, sequences, and functions in schema
--                    `public`, plus ALTER DEFAULT PRIVILEGES so future objects
--                    in `public` automatically receive the same grants.
--   - authenticated: SELECT on `public.profiles` ONLY (used by AuthContext.jsx
--                    to fetch the signed-in user's own profile row; RLS limits
--                    it to auth.uid() = id). All other data access goes through
--                    the Express backend using `service_role`.
--   - anon:          NONE. Never grant privileges on `public` tables to `anon`.
--
-- Idempotent and non-destructive: safe to re-run without dropping or revoking
-- existing data or constraints.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. service_role — full access to all current objects in public
-- -----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- -----------------------------------------------------------------------------
-- 2. service_role — default privileges for future objects in public
-- -----------------------------------------------------------------------------
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON TABLES TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON SEQUENCES TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON FUNCTIONS TO service_role;

-- -----------------------------------------------------------------------------
-- 3. authenticated — minimal privileges derived from client/src
-- -----------------------------------------------------------------------------
-- Only `client/src/context/AuthContext.jsx` queries Postgres directly from the
-- browser: `supabase.from('profiles').select('*').eq('id', userId).single()`.
-- No other `.from(...)` or `.rpc(...)` calls exist in client/src.
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT ON TABLE public.profiles TO authenticated;

-- -----------------------------------------------------------------------------
-- 4. anon — intentionally granted NOTHING
-- -----------------------------------------------------------------------------
-- Unauthenticated callers have no direct table access in `public`.

COMMIT;
