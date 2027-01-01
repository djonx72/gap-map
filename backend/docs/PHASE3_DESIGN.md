# GapMap Phase 3 design contract

## 0. Where this differs from the Phase 3 playbook
1. Email transport is built BEFORE admin and parent invites. Invites send email when a provider is configured and always return a copyable link to the inviter otherwise.
2. School admin = profiles.role 'admin' + a school_admins row. The platform operator acts only through CLI scripts and ADMIN_API_KEY routes. There is no super-admin login and no SUPER_ADMIN_EMAILS.
3. One invites table serves school_admin and parent invites. Pending links live in invites; parent_links holds only 'active' and 'revoked'.
4. Cross-subject findings use evidence from the owning teacher's class only. Only human-reviewed links are used in production.
5. Emails never contain student answers, diagnosis text, concept names, scores or other students' names. Teacher emails: counts, class and quiz names. Parent emails: the child's first name and activity counts.
6. PDFs are generated server-side with pdfkit (streamed), with vector charts.

## 1. Roles and access
- Roles: student, teacher, admin (school admin), parent. profiles.role is the only source of truth, loaded from the database on every request (never cached, never read from the JWT).
- POST /auth/create-profile can create only teacher or student. Admin and parent profiles are created only by invite acceptance.
- requireRole(...roles) attaches req.profile. Admin routes take school_id ONLY from the caller's school_admins row, never from params, query or body. Parent routes verify an active parent_links row on every request.
- Unlinked, revoked or unknown students return the same 404 to parents. An admin asking for another school's resource gets 404.
- ADMIN_API_KEY routes (/admin/ai-usage) stay separate and are never reachable with a user token. School admin routes live under /admin/school/*.
- Browser roles have no table access (0008 posture).

## 2. Invites
- invites(id, kind 'school_admin'|'parent', school_id, email lowercase, student_id nullable, token_hash, created_by, created_at, expires_at, used_at, used_by, revoked_at).
- Token: 32 random bytes, base64url, shown once, stored as SHA-256. TTL INVITE_TTL_DAYS.
- Accept is authenticated and atomic: one conditional UPDATE (used_at null, revoked_at null, expires_at in the future) returning the row. Two concurrent accepts produce exactly one success.
- Accept requires the caller's Supabase email to be CONFIRMED (email_confirmed_at) and equal (case-insensitive) to invite.email. Every failure returns the same 400 "This invite link isn't valid or has expired." (no enumeration).
- A user who already has a profile with a different role cannot accept (409 "Use a different email address for this role.").
- Preview (public, rate limited): kind, school name, masked email, privacy_version; same generic failure.
- Production Supabase MUST have "Confirm email" enabled for these flows.

## 3. Audit log
- audit_log(id, at, actor_id, actor_role, action, target_type, target_id, school_id, meta jsonb). Append-only for the app: service_role gets INSERT and SELECT only.
- meta never holds names, emails (use SHA-256 of the lowercase email), answers or AI text.
- Recorded: invite create/accept/revoke, parent link activate/revoke, consent withdrawal, every parent data view, admin roster views and setting changes, every PDF export.
- Recording never throws into the request; a failure is logged without PII.

## 4. School admin privacy
- Aggregates by default. No group with fewer than MIN_GROUP_SIZE distinct students is shown: return { suppressed: true, reason: 'not_enough_data' }.
- No endpoint returns student names, emails, ids or answers unless schools.admin_can_view_students is true, and then only the roster (name, class membership). Answers, teacher notes and AI text are NEVER returned to admins.
- Teacher names and activity dates are visible to admins.
- Residual risk: differencing across overlapping groups. Mitigation: no per-student figures; classes under MIN_GROUP_SIZE are excluded from comparisons.

## 5. Parent privacy
- Read-only. Parents see what the student sees about themselves (levels, trends, recent activity): no answers, no teacher_report or root-gap text, no class-mates, class averages or rankings.
- AI summary input: concept names, level words, trend direction and counts only. Output is validated (length caps, banned labelling words, no comparisons) else a deterministic template is used. Generated at most once per PARENT_SUMMARY_MIN_INTERVAL_HOURS per child, cached.
- Activation records consent (version, time). Withdrawing consent revokes that parent's links.

## 6. Cross-subject
- concept_prerequisites gains strength ('required'|'helpful'), link_type, is_cross_subject, review_status ('draft'|'reviewed'|'rejected'), rationale, reviewed_by, reviewed_at. Within-subject rows keep behaving as today.
- Links used in production: within-subject, or cross-subject with review_status 'reviewed'. CROSS_SUBJECT_ALLOW_DRAFT=true allows drafts outside production only (the app refuses to start with it in production).
- A finding = (origin, root concept in another subject). Evidence comes only from the owning teacher's class: (a) incorrect usable analyses whose diagnosed root concept is in another subject than the question's concept; (b) diagnostic sessions started from that class's quizzes whose threshold concept is in another subject.
- Confirmed = a diagnostic concluded there, or at least CROSS_SUBJECT_MIN_EVIDENCE incorrect answers by that student. Otherwise 'possible' (hidden by default; never shown to students or in reports).
- The AI concept candidate list for a class includes cross-subject prerequisites of the class's concepts, labelled with their subject.

## 7. PDFs
pdfkit, streamed, no headless browser, embedded fonts covering Latin and Ghanaian letters (ɛ ɔ ŋ), vector charts, LaTeX converted to readable plain text. Filename gapmap-<type>-<8-char hash>-<YYYYMMDD>.pdf. Headers: Cache-Control no-store, nosniff, attachment. At most EXPORT_MAX_CONCURRENT generations at once. Each export is audited.

## 8. Notifications
- EmailTransport interface; providers: resend, console (dev), mock (tests), disabled (default).
- In-app notifications are always created; email is optional. One email per user per type per day. Defaults: teachers daily digest, parents weekly, admins weekly. Ghana is on GMT all year: daily digests at DIGEST_HOUR_UTC, weekly on Monday.
- Emails go only to CONFIRMED addresses and always include a one-click unsubscribe (signed HMAC token) and a preferences link. Delivery is isolated from request paths and from the analysis worker loop.
- Retry backoff NOTIFY_RETRY_BACKOFF_MINUTES, then 'failed'.

## 9. Constants
MIN_GROUP_SIZE 5; INVITE_TTL_DAYS 7; PARENT_SUMMARY_MIN_INTERVAL_HOURS 24; CROSS_SUBJECT_MIN_EVIDENCE 2; EXPORT_MAX_CONCURRENT 3; NOTIFY_CAP_PER_TYPE_PER_DAY 1; NOTIFY_RETRY_BACKOFF_MINUTES [5,30,120]; IN_APP_LIST_LIMIT 20; GAP_WORSENED { was_at_least: 0.7, now_below: 0.5 }; PRIVACY_POLICY_VERSION '1' (bump when PRIVACY.md changes); DIGEST_HOUR_UTC 7; ADMIN_TREND_MAX_WEEKS 26; SCHOOL_AGGREGATE_CACHE_SECONDS 300.

## 10. AI privacy
No Phase 3 AI call receives student names, emails or ids, or any parent data. Student-derived text is entity-encoded and length-capped; outputs are validated.
