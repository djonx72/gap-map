# GapMap

GapMap is an AI-powered learning gap detection platform for teachers and students. Teachers create classes and diagnostic questions, students complete quizzes, and Google Gemini analyses student responses to pinpoint underlying prerequisite learning gaps and generate actionable teacher reports.

## Tech Stack

- **Frontend (`client/`):** React 19, Vite, Tailwind CSS, React Router, Lucide React
- **Backend (`backend/`):** Node.js (ESM), Express 5, Helmet, CORS, Morgan, express-rate-limit, Swagger (`swagger-jsdoc` + `swagger-ui-express`)
- **Database & Auth:** Supabase (PostgreSQL + Supabase Auth)
- **AI Engine:** Google Gemini API

## Folder Structure

```text
gap-map/
├── backend/                 # Express 5 REST API & Gemini AI engine
│   ├── ai/                  # Gemini client, prompt builder, answer analysis, response parser
│   ├── config/              # Env validation (env.js), Supabase clients, Swagger setup
│   ├── controllers/         # Route controllers (auth, classes, questions, submissions)
│   ├── lib/                 # Shared Supabase admin & public client exports
│   ├── middleware/          # Auth token verification, error handler, logger, rate limiters
│   ├── routes/              # Express routers (/auth, /classes, /questions, /submissions)
│   ├── services/            # Business logic and database access
│   ├── tests/               # Standalone AI engine verification scripts
│   ├── validators/          # Request payload validators
│   ├── .env.example         # Backend environment variable template
│   ├── index.js             # Express app entry point
│   └── package.json
├── client/                  # React 19 + Vite + Tailwind CSS SPA
│   ├── public/              # Static public assets
│   ├── src/
│   │   ├── assets/          # Bundled images and icons
│   │   ├── components/      # UI components (auth/, common/, dashboard/)
│   │   ├── context/         # AuthContext (Supabase session & profile state)
│   │   ├── lib/             # Browser Supabase client (publishable key only)
│   │   ├── pages/           # Route pages (login, signup, teacher/student dashboards, quiz)
│   │   ├── services/        # Backend API fetch helpers (auth, classes, questions, submissions)
│   │   ├── App.jsx          # Router & layout definition
│   │   └── main.jsx         # React entry point
│   ├── .env.example         # Client environment variable template
│   ├── vercel.json          # SPA rewrite rule for Vercel deployments
│   ├── vite.config.js       # Vite + Tailwind configuration
│   └── package.json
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
- **Lint**:
  ```bash
  npm run lint
  ```

## API Documentation (Swagger)

When running the backend in development (`NODE_ENV` unset or `NODE_ENV=development`), interactive OpenAPI docs are available at:

- **Swagger UI:** `http://localhost:5000/api-docs`
- **Raw OpenAPI JSON:** `http://localhost:5000/api-docs.json`

> **Production note:** Swagger is automatically disabled when `NODE_ENV=production` — both `/api-docs` and `/api-docs.json` explicitly return `404 Not Found`.

## Database

The PostgreSQL schema, tables, indexes, and Row Level Security (RLS) policies are version-controlled under `supabase/`:

- `supabase/migrations/0001_initial_schema.sql` — creates all 8 `public` tables (`schools`, `profiles`, `classes`, `class_enrollments`, `questions`, `submissions`, `ai_analyses`, `student_profiles`), constraints, and indexes.
- `supabase/migrations/0002_rls_policies.sql` — enables RLS on every table and applies the live policy set (including deliberate service-role-only guards).
- `supabase/README.md` — setup instructions for applying migrations to a fresh Supabase project, seeding an initial school, and notes on the RLS posture.

## Deployment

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
