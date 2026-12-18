# GapMap Phase 2 design contract

## 0. Where this deliberately differs from the Phase 2 playbook
1. Profiles and trajectories are DERIVED on read from immutable evidence. No rolling student_profiles rewrite, no concept_progress table, no backfill. The legacy student_profiles table is still written by existing code, but nothing new reads it.
2. Practice and diagnostic questions come ONLY from a verified AI item pool (concept_items), never from teachers' class banks.
3. Every AI call passes through one guard in the provider layer (rate limit, breaker, usage log).
4. Teacher analytics stay under /insights. Teacher profile views are class-scoped and exclude practice evidence.
5. Charts are hand-built SVG. The quality harness identifies concepts by NAME.

## 1. AI guard
- getProvider() returns a guarded provider. Calls take opts { priority: 'interactive' | 'background', feature, classId?, schoolId? }. 'interactive' means a person is waiting; 'background' is worker/batch work.
- Token bucket: capacity and refill = AI_REQUESTS_PER_MINUTE. A fraction AI_INTERACTIVE_RESERVE of capacity can only be taken by interactive calls.
- Interactive calls wait at most AI_INTERACTIVE_MAX_WAIT_MS for a token, otherwise throw AiBusyError. Background calls wait.
- HTTP 429 → state 'cooldown' until Retry-After (default 60s, cap 300s). All calls are blocked: interactive fail fast, background wait.
- Transient failures (timeout, network, 5xx after provider retries) increment a consecutive counter. At AI_BREAKER_THRESHOLD the breaker opens for AI_BREAKER_OPEN_MS, then allows ONE probe. Success closes it; failure reopens with the duration doubled up to AI_BREAKER_MAX_OPEN_MS. Interactive calls fail fast with AiUnavailableError while open.
- 401/403/404 (and the worker's existing 4xx handling) → state 'config_error' for AI_CONFIG_ERROR_PAUSE_MS with one loud log line.
- A submission is never marked failed because of provider downtime. Only per-job problems (unparseable output) consume attempts.
- One usage-log row per provider call: feature, model, priority, outcome, http_status, latency, attempts, token counts, optional class/school ids. NEVER content, names, answers or student ids.

## 2. Attempts
- quizzes.max_attempts (1–10, default 1). quizzes.show_correct_after ('never'|'submitted'|'closed', default 'closed'). submissions.attempt_number (default 1), unique (student_id, quiz_id, attempt_number, question_id).
- An attempt is COMPLETE when the student has a submission for every question in the quiz. allowed_next = the latest attempt if it is incomplete, else latest + 1 (or 1). A new attempt requires: quiz published (not draft, closed or deleted), allowed_next ≤ max_attempts.
- GET /quizzes/:id/take returns attempt info { attempt_number, max_attempts, attempts_used } and answers 409 'No attempts left.' when exhausted.
- POST /submissions/quiz accepts attempt_number. When present it must equal allowed_next (else 409). If that attempt already has submissions it is an idempotent duplicate and is skipped as today. When absent it defaults to allowed_next (backward compatibility).
- Correct-answer reveal (correct_answer and the question's explanation) appears only in the student's own results, only for attempts they have submitted: 'never' = never; 'submitted' = once the student has no attempts remaining (immediately when max_attempts is 1); 'closed' = once the quiz status is closed.
- Teacher analytics attempt modes: latest (default), first, best (highest count of correct usable answers per student per quiz, ties → latest). After choosing attempts per (student, quiz), dedupe across quizzes per (student, question) by latest submitted_at.

## 3. Evidence model
- Event: { student_id, concept_id, source: 'quiz'|'diagnostic'|'practice', session_id, at, correct, assisted }.
- Quiz answer → one event for its EFFECTIVE concept = analysis.concept_id ?? question.concept_id (null → skipped). Only usable analyses count. session_id = `${quiz_id}:${attempt_number}`; at = submitted_at. Diagnostic step → event for the probed concept (session = diagnostic session). Practice answer → event for the practiced concept (session = practice session); a correct answer that used a hint has assisted=true and counts as HINT_CREDIT.
- Session per (source, session_id, concept): answers, credited_correct, at = latest event time in it.
- session_accuracy = credited_correct / answers. session_weight = SOURCE_WEIGHT[source] × min(1, answers / SESSION_FULL_WEIGHT_ANSWERS).
- score = weighted mean of session_accuracy using weight = session_weight × DECAY^(rank from latest, latest = 0).
- evidence_weight = Σ session_weight (no decay). confidence = min(1, evidence_weight / CONFIDENCE_FULL_WEIGHT).
- level: 'not_enough_data' if confidence < MIN_CONFIDENCE_FOR_LEVEL; else strong (score ≥ 0.8), developing (≥ 0.5), gap (< 0.5). Never call a gap from thin evidence.
- Trajectory measurement k = state computed over the first k sessions of that concept.
- Student's own profile = all sources across all active classes they are enrolled in. Teacher class view = quiz + diagnostic evidence from that class's quizzes only (diagnostics must originate from a quiz in that class). Practice never appears in teacher views or /insights numbers.

## 4. Item pool (concept_items)
- Types in the pool: 'mcq' and 'short' (closed-form, with accepted_answers). No long or worked-steps items.
- Served only when status='active' AND verified=true. Verification = an independent solve (the solver never sees the key) agrees with the key: mcq same option, short matches an accepted answer after normalisation. Unverifiable or mismatching items are never served.
- 2 reports from distinct students → status 'flagged' (not served).
- Grading: mcq deterministic. short → deterministic match against accepted_answers after normalisation (rational-number aware: 0.5 = 1/2 = \frac{1}{2}); on no match call the provider for a verdict (interactive, short timeout); provider failure → verdict 'ungraded'.
- Student-safe item = id, type, difficulty, content, options. Key, accepted answers, explanation and hint are revealed only when the flow allows it.

## 5. Diagnostics
- Eligible origin concepts: concepts with at least one usable incorrect answer in the student's latest attempt of that quiz (effective concept), that have prerequisites, in a class whose quiz has followups_enabled. Offer up to DIAG_MAX_OFFERED, ordered by wrong count desc then profile score asc.
- Engine (pure): start with the origin's direct prerequisites (up to DIAG_MAX_PER_LEVEL, ordered by profile score ascending, unknown treated as 0.45, then name). One 'easy' item per concept. A failed concept expands into ITS prerequisites at depth+1 (max DIAG_MAX_DEPTH, a concept is asked at most once even in diamond graphs). A passed concept's branch stops. 'ungraded' = inconclusive (neither). Stop at DIAG_MAX_QUESTIONS or when no frontier remains.
- Conclusion: threshold concept = the deepest failed concept none of whose asked prerequisites failed (ties → lowest score; others listed as also_shaky). If nothing failed but something passed → status 'origin_itself'. If nothing was graded → 'inconclusive'. Mark 'partial' when the question budget ended before a failed concept's prerequisites were probed.
- Limits: DIAG_SESSIONS_PER_DAY per student; one session per (student, quiz, attempt, origin). Evidence weight for diagnostics is SOURCE_WEIGHT.diagnostic.

## 6. Practice
- Allowed concepts: concepts in subjects of classes the student is enrolled in, plus their prerequisite closure (so a Science gap rooted in Mathematics is practicable).
- Session: PRACTICE_QUESTIONS items for one concept: one easy warm-up first, then medium items (all easy if the student's last practice on that concept was under 40% correct). Never repeat an item the student saw in the last 30 days when alternatives exist.
- Instant feedback after each answer; hints are tracked. Daily cap PRACTICE_SESSIONS_PER_DAY.
- Recommendations: gap concepts from the profile (fallback: developing concepts), replaced by their deepest 'gap' prerequisite when one exists; a recent diagnostic threshold concept goes first. Up to 3, ordered by prerequisite depth desc then score asc.

## 7. Trajectory
- Measurements are sessions per concept (section 3). Charts mark points with confidence below MIN_CONFIDENCE_FOR_LEVEL as hollow.
- Gap cohort = students with at least MIN_MEASUREMENTS measurements on a concept whose FIRST score < GAP_FROM_BELOW. Outcomes: closed (latest ≥ GAP_CLOSED_AT_LEAST), worsened (latest ≤ first − TREND_DELTA), improving (latest ≥ first + TREND_DELTA but not closed), stayed (otherwise).
- 'Closed in a window' compares state as of window start vs now. Class series are weekly buckets (max 26) averaging students whose confidence at that time meets MIN_CONFIDENCE_FOR_LEVEL.
- With fewer than MIN_MEASUREMENTS points the API returns enough_data:false.

## 8. Constants (backend/config/phase2Constants.js)
SOURCE_WEIGHT { quiz: 1, diagnostic: 1.5, practice: 0.4 }; SESSION_FULL_WEIGHT_ANSWERS 3; EVIDENCE_DECAY 0.8; CONFIDENCE_FULL_WEIGHT 3; MIN_CONFIDENCE_FOR_LEVEL 0.5; HINT_CREDIT 0.5; LEVEL { strong: 0.8, developing: 0.5 }; GAP_FROM_BELOW 0.5; GAP_CLOSED_AT_LEAST 0.7; TREND_DELTA 0.1; MIN_MEASUREMENTS 2; DIAG_MAX_QUESTIONS 6; DIAG_MAX_DEPTH 3; DIAG_MAX_PER_LEVEL 3; DIAG_MAX_OFFERED 3; DIAG_SESSIONS_PER_DAY 6; PRACTICE_QUESTIONS 5; PRACTICE_SESSIONS_PER_DAY 10; POOL_TARGET_VERIFIED_PER_CONCEPT 6; POOL_FLAG_AFTER_REPORTS 2; AI env defaults: AI_REQUESTS_PER_MINUTE 60, AI_INTERACTIVE_RESERVE 0.2, AI_INTERACTIVE_MAX_WAIT_MS 8000, AI_BREAKER_THRESHOLD 5, AI_BREAKER_OPEN_MS 60000, AI_BREAKER_MAX_OPEN_MS 300000, AI_CONFIG_ERROR_PAUSE_MS 300000.

## 9. Privacy
No student names, emails or ids go to the AI. Item generation and verification use only concept metadata. Practice and diagnostic grading sends only the answer text and the item. Usage logs hold no content.
