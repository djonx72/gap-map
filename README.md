# GapMap

[![CI](https://github.com/djonx72/gap-map/actions/workflows/ci.yml/badge.svg)](https://github.com/djonx72/gap-map/actions/workflows/ci.yml)

GapMap is an AI-powered learning gap detection platform for teachers and students. Teachers create classes and diagnostic questions, students complete quizzes, and Google Gemini analyses student responses to pinpoint underlying prerequisite learning gaps and generate actionable teacher reports.

## Terminology

- **School admin:** A user with the `admin` profile role and a `school_admins` record. Their school scope comes from that record.
- **Platform operator:** An operational actor who uses CLI scripts or routes protected by `ADMIN_API_KEY`; there is no super-admin login.
- **Parent:** A read-only user linked to a student through an active parent link and consent record.
- **Invite:** A time-limited, single-use link for creating an admin or parent profile. The token is shown once and stored as a hash.
- **Audit log:** An append-only record of specified sensitive actions and data views, with metadata that excludes names, emails, answers, and AI text.

## Tech Stack

- **Frontend (`client/`):** React 19, Vite, Tailwind CSS, React Router, Lucide React
- **Backend (`backend/`):** Node.js (ESM), Express 5, Helmet, CORS, Morgan, express-rate-limit, Swagger (`swagger-jsdoc` + `swagger-ui-express`)
- **Database & Auth:** Supabase (PostgreSQL + Supabase Auth)
- **AI Engine:** Google Gemini API

## Folder Structure

```text
gap-map/
├── backend/                 # Express 5 REST API & Gemini AI engine
│   ├── ai/                  # AI provider abstraction (providers/), prompt builders, answer & report analysis, parsers
│   ├── config/              # Env validation (env.js), Supabase clients, Swagger setup
│   ├── controllers/         # Route controllers (auth, classes, questions, submissions, insights)
│   ├── lib/                 # Shared Supabase admin client export
│   ├── middleware/          # Auth token verification, error handler, logger, rate limiters
│   ├── routes/              # Express routers (/auth, /classes, /questions, /submissions, /insights)
│   ├── scripts/             # Dev-only seed script & manual AI verification scripts
│   ├── services/            # Business logic, database access, and pure insights calculations
│   ├── tests/               # Vitest unit, service, and Supertest route integration tests
│   ├── validators/          # Request payload validators
│   ├── .env.example         # Backend environment variable template
│   ├── app.js               # Express app factory (used by index.js and integration tests)
│   ├── index.js             # HTTP server bootstrap & graceful shutdown
│   └── package.json
├── client/                  # React 19 + Vite + Tailwind CSS SPA
│   ├── public/              # Static public assets
│   ├── src/
│   │   ├── assets/          # Bundled images and icons
│   │   ├── components/      # UI components (auth/, common/, dashboard/, insights/)
│   │   ├── context/         # AuthContext (Supabase session & profile state)
│   │   ├── hooks/           # Shared hooks (useAuth, useAsync)
│   │   ├── lib/             # Browser Supabase client (publishable key only)
│   │   ├── pages/           # Route pages (auth, dashboards, quiz, results, teacher insights)
│   │   ├── services/        # Central apiClient + domain API helpers
│   │   ├── test/            # Vitest + React Testing Library tests
│   │   ├── utils/           # Shared validation & role routing helpers
│   │   ├── App.jsx          # Router & layout definition
│   │   └── main.jsx         # React entry point
│   ├── .env.example         # Client environment variable template
│   ├── vercel.json          # SPA rewrite rule for Vercel deployments
│   ├── vite.config.js       # Vite + Tailwind configuration
│   └── package.json
├── supabase/                # Version-controlled PostgreSQL schema, RLS migrations, and DRAFT seeds
│   ├── migrations/
│   └── seeds/
├── .gitignore               # Root ignore rules (ignores .env, keeps .env.example)
└── README.md
```

## Prerequisites

- **Node.js** (LTS recommended) and `npm`
- **Git**
- A **Supabase** project (URL, publishable/anon key, service-role key, and database connection string)
- A **Google Gemini API key** from [Google AI Studio](https://aistudio.google.com/apikey)

## Local Setup

Clone the repository first:

```bash
git clone https://github.com/djonx72/gap-map.git
cd gap-map
```

### 1. Backend Setup

```bash
cd backend
cp .env.example .env
npm install
```

Open `backend/.env` and fill in every `REPLACE_ME` value:

- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` — from **Supabase Dashboard → Project Settings → API / API Keys**
- `DATABASE_URL` — from **Supabase Dashboard → Project Settings → Database → Connection string (URI)**
- `GEMINI_API_KEY` — from [Google AI Studio](https://aistudio.google.com/apikey)
- `FRONTEND_URL` — `http://localhost:5173` for local development
- Optional defaults: `NODE_ENV=development`, `PORT=5000`, `BACKEND_URL` (production only)
- Optional AI provider & Gemini/Claude tuning: `AI_PROVIDER` (`gemini` default, or `claude`), `GEMINI_MODEL` (default `gemini-3.8-flash`), `GEMINI_TIMEOUT_MS` (default `30000`), `GEMINI_MAX_ATTEMPTS` (default `3`, clamped `1–5`), `GEMINI_THINKING_LEVEL` (default `low`; set to `""` to omit `thinkingConfig`), `ANTHROPIC_API_KEY` (required when `AI_PROVIDER=claude`), `ANTHROPIC_MODEL` (default `claude-haiku-4-5`)
- Optional AI guard & usage-log tuning (defaults in `backend/config/engineConstants.js`): `AI_REQUESTS_PER_MINUTE` (default `60`; `GEMINI_MAX_RPM` still works as a fallback alias), `AI_INTERACTIVE_RESERVE` (default `0.2`), `AI_INTERACTIVE_MAX_WAIT_MS` (default `8000`), `AI_BREAKER_THRESHOLD` (default `5`), `AI_BREAKER_OPEN_MS` (default `60000`), `AI_BREAKER_MAX_OPEN_MS` (default `300000`), `AI_CONFIG_ERROR_PAUSE_MS` (default `300000`), `AI_USAGE_LOG_ENABLED` (default `true`)
- Optional background analysis worker tuning: `ANALYSIS_WORKER_ENABLED` (default `true`), `ANALYSIS_CONCURRENCY` (default `5`, clamped `1–10`), `ANALYSIS_POLL_INTERVAL_MS` (default `2000`), `ANALYSIS_MAX_ATTEMPTS` (default `3`)

> **AI guard state scope:** The token bucket, 429 cooldown, circuit breaker, config-error pause, and usage-log buffer in `backend/ai/guard/` are **in-process** per Node instance. On multi-instance deployments, each instance maintains its own rate-limit budget and breaker state (effective provider RPM ceiling = `AI_REQUESTS_PER_MINUTE × instance_count`), though `ai_usage_log` rows aggregate into the shared database table.

> **Gemini billing warning:** The Gemini free tier (5 requests/min, 20/day) cannot support a pilot. Enable billing on the Google project and set a budget alert before running a pilot.

> On startup, `backend/config/env.js` validates all required variables and exits immediately if any are missing.

### 2. Client Setup

In a new terminal from the repo root:

```bash
cd client
cp .env.example .env
npm install
```

Open `client/.env` and fill in:

- `VITE_SUPABASE_URL` — your Supabase project URL
- `VITE_SUPABASE_PUBLISHABLE_KEY` — your Supabase publishable/anon key
- `VITE_API_BASE_URL` — `http://localhost:5000` (no trailing slash)
- `VITE_PILOT_REQUEST_URL` *(optional)* — external URL for "Request pilot access" links on the landing page
- `VITE_CONTACT_EMAIL` *(optional)* — contact email used as a `mailto:` fallback for "Request pilot access" when `VITE_PILOT_REQUEST_URL` is unset

## Running Locally

### Backend (`backend/`)

- **Development** (auto-reloads with `nodemon`):
  ```bash
  npm run dev
  ```
- **Production**:
  ```bash
  npm start
  ```
- **Tests & migration check**:
  ```bash
  npm test
  npm run check:migrations
  ```
- **AI quality harness** *(live API — NOT run in `npm test` or CI)*:
  **When to run it:** after any prompt, model, or concept-list change.
  ```bash
  # Dry run (zero AI/DB calls)
  node scripts/runQualityHarness.js

  # Run live evaluation against the configured AI provider
  node scripts/runQualityHarness.js --run

  # Export/import teacher review CSV before trusting scores or saving a baseline
  npm run quality:export
  npm run quality:import -- tests/quality/review/cases_for_review.csv --reviewer "Teacher Name"

  # Save current reviewed run as baseline.json
  npm run quality:baseline

  # Run offline diagnostic descent scenarios
  node scripts/runDiagnosticQuality.js
  ```
- **Requeue failed AI analysis jobs** (dry-run by default; never prints student answer text; refuses under `NODE_ENV=production` unless `--confirm` is passed explicitly):
  ```bash
  # Dry-run: list failed jobs grouped by last_error
  node scripts/requeueFailedJobs.mjs

  # Requeue all failed jobs (or scope to a single quiz with --quiz <uuid>)
  node scripts/requeueFailedJobs.mjs --confirm
  node scripts/requeueFailedJobs.mjs --quiz <quiz-uuid> --confirm
  ```

The backend runs on `http://localhost:5000` by default (health check at `GET /`).

### Client (`client/`)

- **Development** (Vite dev server at `http://localhost:5173`):
  ```bash
  npm run dev
  ```
- **Production build & local preview**:
  ```bash
  npm run build
  npm run preview
  ```
- **Lint & Tests**:
  ```bash
  npm run lint
  npm test
  ```

## API Documentation (Swagger)

When running the backend in development (`NODE_ENV` unset or `NODE_ENV=development`), interactive OpenAPI docs are available at:

- **Swagger UI:** `http://localhost:5000/api-docs`
- **Raw OpenAPI JSON:** `http://localhost:5000/api-docs.json`

> **Production note:** Swagger is automatically disabled when `NODE_ENV=production` — both `/api-docs` and `/api-docs.json` explicitly return `404 Not Found`.

## Teacher Insights & Concept Attribution

Teacher insights endpoints (`/insights/:classId/{dashboard,overview,heatmap,students/:studentId,topic,report}`) accept optional `?quizId=<uuid>` (published or closed quiz in this class) and `?groupBy=topic|concept` (default `topic`) query parameters.

- **Concept attribution rule (`groupBy=concept`):** wrong answers count against the AI-diagnosed root-gap concept (`ai_analyses.concept_id`), while correct answers count for the question's tagged concept (`questions.concept_id`), resolved via `effective_concept_id = analysis.concept_id ?? question.concept_id ?? null`. Pending answers (awaiting a usable analysis) are attributed to the question's tagged concept. Usable answers with no effective concept are counted in `unclassified_count` and excluded from the concept grid.
- **Trajectory "gap closed" definition:** a student's gap on a concept is classified as **closed** when their concept score is **below 0.5** at the first measurement and **at or above 0.7** at the latest measurement, with **at least 2 measurements**. See [backend/docs/PHASE2_DESIGN.md](./backend/docs/PHASE2_DESIGN.md) for the full Phase 2 evidence model and deliberate design choices.

## Soft-Delete Semantics

`classes`, `questions`, and `quizzes` support soft deletion via a nullable `deleted_at timestamptz` column (`0011_soft_delete.sql`) so records can be hidden without destroying historical submissions or analyses. Canonical rules (also documented in `backend/services/activeRecords.js`):

- **Active class:** `classes.deleted_at IS NULL`.
- **Active question or quiz:** its own `deleted_at IS NULL` **and** its parent class is active (`classes.deleted_at IS NULL`).
- **Invisibility:** hidden rows are ignored across browse, join, class/question/quiz listing, take, submit, status, results, analytics, roster, summaries, and scripts. Direct lookups by ID return the same generic `404` as "not found".
- **Quiz totals & completion:** a student's quiz total and completion counts include only active questions in that quiz.
- **Reserved class codes:** a soft-deleted class's `class_code` cannot be joined (generic `404`) and remains reserved so it is never re-issued.
- **Background worker:** any `analysis_jobs` row whose submission's question, quiz, or class is soft-deleted is marked `status = 'failed'`, `last_error = 'source_deleted'` without calling the AI.
- **Removing a student (`DELETE /classes/:id/students/:studentId`):** hard-deletes only the `class_enrollments` row. Submissions and analyses are preserved; the student immediately loses access (403/404) and disappears from class analytics. If the student rejoins using the class code, their historical submissions and analyses automatically reappear in class views.

## Database

Version-controlled PostgreSQL migrations and Row Level Security (RLS) policies live under `supabase/migrations/`. Apply them in strict numeric order:

1. `supabase/migrations/0001_initial_schema.sql` — core tables, constraints, and indexes
2. `supabase/migrations/0002_rls_policies.sql` — defense-in-depth RLS policies across all tables
3. `supabase/migrations/0003_ai_analyses_unique_constraint.sql` — 1-to-1 unique constraint on `ai_analyses(submission_id)`
4. `supabase/migrations/0004_phase1_completion_fields.sql` — optional `questions.explanation` and AI-generated `ai_analyses.next_step`
5. `supabase/migrations/0005_quizzes.sql` — quizzes, ordered quiz questions, and `submissions.quiz_id` backfill
6. `supabase/migrations/0006_analysis_jobs.sql` — async AI analysis job queue and backfill
7. `supabase/migrations/0007_table_grants.sql` — explicit `service_role` and minimal `authenticated` table grants (plus default privileges)
8. `supabase/migrations/0008_revoke_excess_grants.sql` — revokes excess `anon`/`authenticated` table grants (and default privileges), retains only `SELECT` on `public.profiles` for `authenticated`, and drops the unused profile self-update policy
9. `supabase/migrations/0009_concepts.sql` — controlled concept graph (`concepts`, `concept_prerequisites`, `subject_aliases`) and optional concept linkage on `questions` and `ai_analyses` (followed by the DRAFT seed `supabase/seeds/concepts_seed.sql`; see `supabase/seeds/README.md`)
10. `supabase/migrations/0010_class_summaries.sql` — persisted teacher class gap reports (`class_summaries`) per `(class_id, quiz_id, group_by)` scope
11. `supabase/migrations/0011_soft_delete.sql` — soft-delete columns (`deleted_at`) on `classes`, `questions`, and `quizzes`, partial active-row indexes, and updated defense-in-depth RLS policies
12. `supabase/migrations/0012_ai_usage_log.sql` — `ai_usage_log` table for provider call telemetry (no student content/PII)
13. `supabase/migrations/0013_quiz_attempts.sql` — `submissions.attempt_number`, `quizzes.max_attempts`, `quizzes.show_correct_after`
14. `supabase/migrations/0014_class_summary_attempt_mode.sql` — `attempt_mode` scope on `class_summaries`
15. `supabase/migrations/0015_class_levels_and_school_concepts.sql` — class learner levels and school-scoped concepts
16. `supabase/migrations/0016_question_generation_metadata.sql` — `ai_generated` and `generation_meta` columns on `questions`
17. `supabase/migrations/0017_concept_items.sql` — verified AI item pool (`concept_items`, `concept_item_reports`)
18. `supabase/migrations/0018_canonical_subject_aliases.sql` — canonical subject alias mappings
19. `supabase/migrations/0019_concept_suggestion_reviews.sql` — teacher concept suggestion review tracking
20. `supabase/migrations/0020_diagnostic_sessions.sql` — `quizzes.followups_enabled`, `diagnostic_sessions`, `diagnostic_steps`
21. `supabase/migrations/0021_practice_sessions.sql` — `practice_sessions`, `practice_answers`
22. `supabase/migrations/0022_concept_profiles_and_progress.sql` — concept-keyed `student_profiles` fields, `analysis_jobs.provider_failures`, `concept_progress`

See `supabase/README.md` for step-by-step setup instructions, seeding an initial school, and notes on the RLS posture. Run `npm run check:migrations` in `backend/` to verify migration numbering and table coverage.

## Deployment

### Password reset setup

GapMap uses Supabase JS's default implicit hash recovery flow (`redirectTo = <origin>/reset-password`). Before testing or piloting password reset, complete these manual steps in the Supabase Dashboard:

1. **Configure URLs (Authentication → URL Configuration):**
   - Set **Site URL** to your production frontend origin (e.g. `https://your-app.vercel.app`).
   - Add both redirect URLs to **Redirect URLs**:
     - `https://<your-production-url>/reset-password`
     - `http://localhost:5173/reset-password`
2. **Enforce password strength on the Auth API (Authentication → Sign In / Providers → Email):**
   - Set minimum password length to **8** and enable the password-strength requirement (uppercase, lowercase, digits, and symbols) so Supabase enforces the same rules as `client/src/lib/passwordRules.js`.
3. **Configure custom SMTP before a pilot (Project Settings → Authentication → SMTP Settings):**
   - **Warning:** Supabase's built-in email sender is heavily rate-limited (intended for development/testing only) and will reject reset emails quickly in a real school pilot. Configure a custom SMTP provider (e.g. Resend, Postmark, SendGrid, or SES) before onboarding teachers and students.

#### Production troubleshooting: reset link opens `localhost` / email says "Supabase"

The client always sends `redirectTo = <current origin>/reset-password`. Supabase only honours it if that exact URL is in the **Redirect URLs** allow-list; otherwise it silently falls back to the **Site URL**. A reset link that lands on `localhost` therefore means one of:

1. **Site URL is still `http://localhost:5173`** — change it to your production origin (Authentication → URL Configuration).
2. **The production URL is missing from Redirect URLs** — add `https://<your-production-url>/reset-password` (a wildcard such as `https://<your-production-url>/**` also works).
3. **The request was made from localhost** — the link follows the origin the user was on when they clicked "Send reset link".

After changing these, request a **new** reset email (old links keep the old redirect).

**Branded sender and email:** the "Supabase" name comes from the built-in sender. In Authentication → SMTP Settings enable custom SMTP and set **Sender name** `GapMap` and a **Sender email** on your own domain. Then in Authentication → Emails → Reset Password set the subject to `Reset your GapMap password` and paste the body from [`supabase/email-templates/recovery.html`](./supabase/email-templates/recovery.html). Without custom SMTP the sender name cannot be changed.

### Backend on Render

1. Create a new **Web Service** on [Render](https://render.com) connected to this repository.
2. Configure the service:
   - **Root Directory:** `backend`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
3. Add all required environment variables in the Render dashboard:
   - `NODE_ENV=production`
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `DATABASE_URL`
   - `GEMINI_API_KEY`
   - `FRONTEND_URL` (your deployed Vercel URL, e.g. `https://your-app.vercel.app`)
   - `BACKEND_URL` (optional; your Render service URL for production startup logs)

### Client on Vercel

1. Import this repository into [Vercel](https://vercel.com).
2. Set the **Root Directory** to `client` (Vite is auto-detected, and `client/vercel.json` handles SPA rewrites).
3. Add the client environment variables in Vercel Project Settings:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `VITE_API_BASE_URL` (your deployed Render backend URL, no trailing slash)

## Security Notes

- **Never commit `.env` files.** Only `.env.example` templates with placeholder values belong in Git.
- **`SUPABASE_SERVICE_ROLE_KEY` is server-side only.** It bypasses Supabase Row Level Security (RLS) and must never be placed in `client/`, prefixed with `VITE_`, or exposed to the browser.
- **All `VITE_*` variables are public.** Vite inlines them into the compiled frontend bundle—only store non-secret configuration (such as the Supabase URL, publishable key, and backend base URL) in `client/.env`.
- **Data Retention & Privacy:** See [PRIVACY.md](./PRIVACY.md) for the Phase 1 data minimisation, retention schedule, and cascade deletion policy.
