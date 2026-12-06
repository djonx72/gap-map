# GapMap — Data Retention & Privacy Policy (Phase 1 Prototype)

This document defines how GapMap collects, stores, retains, and deletes student and teacher data during the Phase 1 prototype and school pilot phases.

## 1. Data Minimisation

GapMap collects only the minimum data needed to deliver diagnostic learning feedback:

- **Account & Profile:** email address (in Supabase Auth), full display name, role (`teacher` or `student`), and school affiliation (`school_id`, `school_name`).
- **Classroom Data:** class name, subject, teacher-authored questions, student quiz submissions, AI diagnostic analyses, and per-topic mastery profiles.
- **No unnecessary PII in AI requests:** When analysing an individual answer or generating a class gap report, GapMap **never** sends student names, emails, user IDs, or school names to Google Gemini. Class reports send only canonical topic labels, aggregate accuracy/attempt counts, and grouped conceptual root-gap labels.
- **Log Redaction:** Server-side request logs redact passwords, tokens, emails, student answers, question content, and AI diagnostic text.

## 2. Access Control

- All protected API routes require a verified Supabase Bearer JWT.
- Teachers can only access classes they own and students enrolled in those classes.
- Students can only access classes they are enrolled in and their own submissions/results; `questions.correct_answer`, `questions.explanation`, `classes.class_code`, and `ai_analyses.teacher_report` are never returned to student endpoints.
- Row Level Security (RLS) is enabled across all PostgreSQL tables as defense-in-depth.

## 3. Retention Schedule

| Data Category | Retention Period | Rationale |
|---|---|---|
| Active school / class / question bank | Duration of school term or pilot | Needed for ongoing teacher insights |
| Student quiz submissions & `ai_analyses` | End of academic year (max 12 months) or 30 days after pilot concludes | Supports teacher remediation without indefinite retention |
| `student_profiles` mastery summaries | End of academic year (max 12 months) or upon account deletion | Tracks topic mastery across quizzes |
| Synthetic dev/test seed accounts (`@seed.gapmap.test`) | Deleted immediately after testing via `--cleanup` | Never retained in staging or production |
| Server HTTP/error logs | Managed by host (Render) rolling retention (≤ 30 days) | Security & operational debugging only |

## 4. Deletion & Right to Erasure

All user-owned tables (`profiles`, `class_enrollments`, `submissions`, `ai_analyses`, `student_profiles`) are configured with `ON DELETE CASCADE` foreign keys anchored to `auth.users(id)`.

- **Deleting a student or teacher account** in Supabase Auth automatically cascades and permanently removes their profile, class enrolments, quiz submissions, AI analyses, and mastery profile rows.
- **Deleting a class** automatically cascades and removes all questions, enrolments, submissions, and AI analyses belonging to that class.
- **School / Parent / Student deletion requests:** Schools or guardians may request deletion of a student's or class's records at any time. Requests are fulfilled within **7 business days** by removing the target user(s) or class in Supabase.

## 5. Sub-Processors

- **Supabase (PostgreSQL & Auth):** Primary encrypted-at-rest data store and authentication provider.
- **Google Gemini API:** Stateless diagnostic inference on anonymised question/answer text (no student PII transmitted).
- **Vercel / Render:** HTTPS-enforced frontend and backend hosting.
