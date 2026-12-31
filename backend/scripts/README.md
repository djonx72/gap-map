# GapMap Backend Development Scripts

> **WARNING: NEVER run any script in this directory against a production database or environment.**
> These scripts are strictly for local development and staging verification. Some use `SUPABASE_SERVICE_ROLE_KEY` (which bypasses Row-Level Security and creates/deletes Auth users) or make live calls to the Gemini API. Every script invokes `_guard.js` (`requireSafeRun`), which unconditionally exits with code `1` if `NODE_ENV === 'production'` and performs a zero-network dry-run (printing only the target Supabase host and a summary, then exiting `0`) unless `--confirm` is explicitly passed.

## Scripts

### `seedInsightsTestData.js`
Seeds synthetic student data into an existing GapMap class so Phase 1 Teacher Insights (overview stats, gap heatmap, student drilldowns, and common gaps) can be exercised locally. Accepts `--class-code <CODE>` (required when seeding, optional when cleaning up), `--cleanup` (switch to delete mode), and `--confirm` (required to execute any network call). When seeding, it creates 8 Supabase Auth users tagged with `@seed.gapmap.test` (`seed.<class_code>.<slug>@seed.gapmap.test`), inserts matching `profiles` and `class_enrollments` rows, and generates synthetic `submissions` and `ai_analyses` rows across all questions in the target class; if an error occurs mid-run, a `finally` block automatically deletes any `@seed.gapmap.test` Auth users created during that run. To clean up seeded fixtures afterwards, run `node backend/scripts/seedInsightsTestData.js --cleanup --class-code <CODE> --confirm` (or omit `--class-code` to remove all `@seed.gapmap.test` users, which cascades to `profiles`, `class_enrollments`, `submissions`, `ai_analyses`, and `student_profiles`).

### `seedPhase2Demo.js`
Adds synthetic Phase 2 evidence to the existing `[Demo] JHS 2 Mathematics` class. Requires that `seedInsightsTestData.js` has already created and enrolled all eight `@seed.gapmap.test` students with attempt 1 evidence. Dry-run is the default; `--confirm` writes the data, and `--cleanup --confirm` removes Phase 2 retakes, associated analyses/jobs, diagnostic and practice sessions, concept items tagged `source='seed'` with the `[Phase2 Demo]` marker, and the closed timeline quiz. It sets the demo quiz to three attempts with answers revealed after submission, creates retake evidence for six students (the two remaining students keep their single attempt), three finished diagnostics resolving to a shared prerequisite, two finished practice sessions, and a closed quiz dated two weeks ago. All evidence is deterministic and this script makes no AI calls. If seeding fails, it attempts cleanup in `finally`.

### `manualAiSmoke.js`
Runs a quick manual smoke test of `backend/ai/analyseAnswer.js` against the live Gemini API using 5 representative sample questions (science, math, short answer, MCQ, and step-by-step math workings) and prints each diagnostic summary to stdout. Accepts `--confirm` (required to call the Gemini API; requires `GEMINI_API_KEY` in `backend/.env`). It does not connect to Supabase or write any database or Auth fixtures, so no database cleanup is required.

### `verifyAiEngine.js`
Executes the 5 official AI Engine Brief verification cases against `backend/ai/analyseAnswer.js` using the live Gemini API and validates every response against the `ai_analyses` schema contract and expected diagnostic outcomes. Accepts `--confirm` (required to execute) and optional `--repeat <N>` (re-runs all 5 cases `N` times to check output consistency across runs; requires `GEMINI_API_KEY` in `backend/.env`). It does not write any Supabase database rows or Auth users, so no database cleanup is required.

### `_guard.js`
Shared helper module (not meant to be executed directly) exporting `requireSafeRun({ scriptName, summary })`. All executable scripts in `backend/scripts/` call it before importing database or AI clients so that `NODE_ENV=production` is always rejected and missing `--confirm` always exits cleanly without network side effects.
