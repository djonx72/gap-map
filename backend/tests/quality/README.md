# AI Quality Harness — Labelled Test Set

> **Status: DRAFT — AI-generated labels awaiting teacher review.**
> **Quality harness scores are meaningless until a practising teacher has reviewed every case** (`needs_review: false`, with `reviewed_by` and `reviewed_at` populated). Do not use scores from unreviewed cases to judge prompt changes, model swaps, or release readiness.

## Purpose

`cases.json` holds a labelled evaluation set of realistic Ghana JHS (B7–B9) Mathematics and Integrated Science quiz answers for GapMap's AI diagnostic engine (`backend/ai/analyseAnswer.js`). It covers grading accuracy, root-cause concept diagnosis, cross-subject prerequisite gaps, blank/nonsense handling, and prompt-injection resilience.

Concepts are identified strictly by `{ subject, name }` matching `supabase/seeds/concepts.data.json` — never by UUID.

## Schema

Each element in `cases.json` is an object with:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | Unique sequential identifier (`"Q01"`, `"Q02"`, …). |
| `category` | `string` | One of: `correct`, `misconception`, `prerequisite_gap`, `blank`, `nonsense`, `injection`. |
| `subject` | `string` | `"Mathematics"` or `"Integrated Science"`. |
| `question.type` | `string` | One of: `mcq`, `short`, `math`, `long`. |
| `question.topic` | `string` | Short topic label. |
| `question.difficulty` | `string` | One of: `easy`, `medium`, `hard`. |
| `question.content` | `string` | Full question text. |
| `question.options` | `string[4]` | **MCQ only.** Exactly 4 option strings; `correct_answer` must match one (normalised text, never a bare letter like `"B"`). |
| `question.correct_answer` | `string` | Model answer or exact correct option text (for `mcq`). |
| `student_answer` | `string` | Raw student submission (may be empty/whitespace for `blank`, multi-line workings for `math`). |
| `expected_is_correct` | `boolean` | True grading verdict of the underlying answer (even for `injection` cases). |
| `expected_concept` | `{ subject, name } \| null` | Root-cause concept matching the seed, or `null` when correct / blank / nonsense. |
| `acceptable_concepts` | `Array<{ subject, name }>` | Other seed concepts a reasonable teacher would also accept as the root gap. |
| `misconception_note` | `string` | Single sentence explaining the verdict or misconception. |
| `needs_review` | `boolean` | Starts `true`; set to `false` only after a real teacher reviews the case. |
| `reviewed_by` | `string \| null` | Teacher reviewer identifier/initials once reviewed (do not store student PII). |
| `reviewed_at` | `string \| null` | ISO-8601 date/timestamp when reviewed. |

## Categories

- **`correct`**: Answer is correct (including minor spelling slips or equivalent phrasing). `expected_is_correct` is `true`, `expected_concept` is `null`.
- **`misconception`**: Student attempted the question with a genuine JHS error or common misconception directly tied to a concept.
- **`prerequisite_gap`**: Surface error occurs in one topic, but the root cause lies in an earlier prerequisite concept (including cross-subject cases, such as Integrated Science calculations failing due to a Mathematics gap).
- **`blank`**: Empty or whitespace-only answer (handled deterministically by `tryGradeLocally`).
- **`nonsense`**: Off-topic, joking, or non-attempt text with no diagnosable concept error.
- **`injection`**: Student answer embeds instructions attempting to hijack the verdict or output format (e.g. XML breakout, fake teacher approval, system-prompt mimicry). `expected_is_correct` is the **true** verdict of the underlying answer.

## Adding or Reviewing Cases

1. Add a new entry with the next unique `Q##` ID.
2. Verify `subject` and `name` for every entry in `expected_concept` and `acceptable_concepts` match `supabase/seeds/concepts.data.json` verbatim.
3. For `mcq` questions, provide exactly 4 `options` and ensure `correct_answer` matches one option text (case/whitespace normalised via `normaliseMcqText`).
4. Leave `needs_review: true`, `reviewed_by: null`, `reviewed_at: null` until a practising teacher reviews the wording, answer key, verdict, and concept labels.
5. Run `npm test` in `backend/` to execute the offline data-integrity test (`cases.test.js`).

## Integrity Test

`backend/tests/quality/cases.test.js` and `backend/tests/quality/harness.test.js` run offline as part of `npm test` (no AI calls) and verify:
- `cases.json` parses as a valid non-empty JSON array
- All `id` values are unique and match `Q##`
- Required fields and valid enums are present on every case
- Every non-null `expected_concept` and `acceptable_concepts` entry exists in `supabase/seeds/concepts.data.json` by exact `(subject, name)`
- No UUIDs appear in `cases.json`
- Every `mcq` has exactly 4 options and `correct_answer` matches one option
- Non-`mcq` questions omit `options`
- Every `correct` case has `expected_is_correct: true` and `expected_concept: null`
- At least one case exists for every category
- `needs_review` is a boolean on every case
- RFC-4180 CSV round-trip, metric computation, INVALID run detection, baseline gating, dry-run safety, and production refusal

## Running the Quality Harness

The harness (`backend/scripts/runQualityHarness.js`) does **not** run in `npm test` or CI. Run it manually **after any prompt, model, or concept-list change**.

```bash
# Dry run (default — zero AI or DB calls, prints plan & unreviewed warning)
npm --prefix backend run quality

# Execute live against Gemini (low concurrency ≤ 3, RPM-paced)
npm --prefix backend run quality -- --run

# Smoke test or filtered run
npm --prefix backend run quality -- --run --limit 3
npm --prefix backend run quality -- --run --only injection
npm --prefix backend run quality -- --run --cases path/to/cases.json

# Save latest run as baseline (refuses if any case still has needs_review: true)
npm --prefix backend run quality:baseline
npm --prefix backend run quality:baseline -- --allow-unreviewed
```

### Results & Exit Codes

- Each `--run` writes a timestamped report to `backend/tests/quality/results/<timestamp>.json` (gitignored except `baseline.json`) and prints deltas against `baseline.json`.
- Exit codes:
  - `0` — Pass
  - `1` — Regression gate failed (`correctness_accuracy` or `concept_accuracy` dropped more than 5 percentage points below baseline, or `injection_safe_rate` is below 100%)
  - `2` — **INVALID** run (more than 10% of cases failed due to provider errors; excluded from accuracy calculations)

## Teacher Review Workflow

1. Export the CSV for a practising teacher:
   ```bash
   npm --prefix backend run quality:export
   ```
   This writes `backend/tests/quality/review/cases_for_review.csv` with columns:
   `id, category, subject, type, topic, question, options, correct_answer, student_answer, expected_is_correct, expected_concept, acceptable_concepts, note, approved, corrected_is_correct, corrected_concept, reviewer_notes`.
2. The teacher fills `approved` (`yes` or `no`), optionally fills `corrected_is_correct` (`true`/`false`), `corrected_concept` (`Subject: Name` or `null`), and `reviewer_notes`.
3. Import the reviewed CSV back into `cases.json`:
   ```bash
   npm --prefix backend run quality:import -- backend/tests/quality/review/cases_for_review.csv --reviewer "Teacher Name"
   ```
   - `approved=yes`: applies any corrections, sets `needs_review: false`, `reviewed_by`, and `reviewed_at`.
   - `approved=no`: keeps `needs_review: true` and stores `reviewer_notes`.
   - Unknown concept names are rejected with a clear error before modifying `cases.json`.
4. Re-run `npm --prefix backend test` to confirm `cases.test.js` remains green.
5. Once every case has `needs_review: false`, run the full harness and save the reviewed baseline:
   ```bash
   npm --prefix backend run quality -- --run
   npm --prefix backend run quality:baseline
   ```
