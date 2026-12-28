// backend/ai/questionGeneration/verifyDrafts.js
// Independent batched self-check for generated MCQ, short, and math drafts.
// The solver prompt NEVER receives correct_answer, explanation, or distractor_notes.

import { answersMatch } from '../../lib/answerNormalise.js';
import { sanitise } from './buildGenerationPrompt.js';

const SOLVER_SYSTEM_PROMPT = `You are an independent subject-matter solver. Solve each question independently and concisely.

Mathematics expressions may contain LaTeX between $...$.

CRITICAL RULES:
- Respond ONLY with a valid JSON array.
- No text before or after the JSON.
- No markdown backticks.
- For each input question, return an object:
  {
    "draft_id": "exact draft_id from the input",
    "answer": "your final answer (for mcq, copy the exact matching option text; for short/math, the concise final value or expression)"
  }
- If a question is ambiguous or cannot be solved deterministically, set "answer": null.`;

export function buildSolverPrompt(drafts) {
  const solvable = (drafts || []).filter((d) => d && d.type !== 'long');

  const itemsXml = solvable
    .map((d) => {
      const optionsXml =
        d.type === 'mcq' && Array.isArray(d.options)
          ? `\n    <options>\n${d.options
              .map((opt) => `      <option>${sanitise(opt, 300)}</option>`)
              .join('\n')}\n    </options>`
          : '';
      return `  <question>
    <draft_id>${sanitise(d.draft_id, 64)}</draft_id>
    <type>${sanitise(d.type, 20)}</type>
    <content>${sanitise(d.content, 5000)}</content>${optionsXml}
  </question>`;
    })
    .join('\n');

  const userMessage = `<solve_request>\n${itemsXml}\n</solve_request>`;
  return {
    systemPrompt: SOLVER_SYSTEM_PROMPT,
    userMessage,
  };
}

function parseSolverArray(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return [];
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  const parsed = JSON.parse(cleaned);
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.answers)) return parsed.answers;
  if (parsed && Array.isArray(parsed.results)) return parsed.results;
  return [];
}

/**
 * Runs ONE batched independent solver call for all non-long drafts.
 * Never sends correct_answer, explanation, or distractor_notes to the model.
 *
 * @returns {Promise<{ drafts: Array<Object>, ai_available: boolean }>}
 */
export async function verifyDrafts(provider, drafts, opts = {}) {
  const list = Array.isArray(drafts) ? drafts : [];
  const solvable = list.filter((d) => d.type !== 'long');

  if (solvable.length === 0) {
    return {
      drafts: list.map((d) => ({
        ...d,
        check: {
          status: 'unverifiable',
          note: 'Open-ended answer requires teacher review.',
        },
      })),
      ai_available: true,
    };
  }

  const { systemPrompt, userMessage } = buildSolverPrompt(solvable);
  let solvedByDraftId = new Map();
  let aiAvailable = true;

  try {
    const rawText = await provider.generateJson(systemPrompt, userMessage, {
      priority: 'interactive',
      feature: 'question_generation',
      classId: opts.classId ?? null,
      schoolId: opts.schoolId ?? null,
    });
    const parsed = parseSolverArray(rawText);
    for (const item of parsed) {
      if (item && typeof item.draft_id === 'string') {
        solvedByDraftId.set(item.draft_id, item.answer ?? null);
      }
    }
  } catch (err) {
    aiAvailable = false;
    console.error('[verifyDrafts] Independent solver check failed:', err?.message || err);
  }

  const checked = list.map((draft) => {
    if (draft.type === 'long') {
      return {
        ...draft,
        check: {
          status: 'unverifiable',
          note: 'Open-ended answer requires teacher review.',
        },
      };
    }

    if (!aiAvailable) {
      return {
        ...draft,
        check: {
          status: 'unverifiable',
          note: 'Independent check unavailable right now. Review carefully before saving.',
        },
      };
    }

    const solverAnswer = solvedByDraftId.get(draft.draft_id);
    if (solverAnswer === undefined || solverAnswer === null || String(solverAnswer).trim() === '') {
      return {
        ...draft,
        check: {
          status: 'unverifiable',
          note: 'Solver could not determine a single answer.',
        },
      };
    }

    const matched = answersMatch(solverAnswer, draft.correct_answer);
    if (matched) {
      return {
        ...draft,
        check: {
          status: 'verified',
          note: 'Independent solve matched the answer key.',
        },
      };
    }

    return {
      ...draft,
      check: {
        status: 'mismatch',
        note: `Independent solve returned "${String(solverAnswer).trim().slice(0, 120)}".`,
      },
    };
  });

  return { drafts: checked, ai_available: aiAvailable };
}
