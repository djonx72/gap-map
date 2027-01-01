import crypto from 'node:crypto';
import express from 'express';
import supabaseAdmin from '../lib/supabaseAdmin.js';

const router = express.Router();

export const ROUTE_MANIFEST = [
  { method: 'get', path: '/ai-usage' },
];

function keysEqual(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * @swagger
 * tags:
 *   name: Admin
 *   description: Internal operator endpoints gated by ADMIN_API_KEY
 */

/**
 * @swagger
 * /admin/ai-usage:
 *   get:
 *     summary: Get aggregated AI usage metrics from ai_usage_log
 *     description: >
 *       Returns 404 when ADMIN_API_KEY is not configured, and 401 when the
 *       `x-admin-key` header is missing or incorrect. Contains only aggregate
 *       counts and token totals — never prompts, answers, or student identifiers.
 *     tags: [Admin]
 *     security: [{ AdminApiKey: [] }]
 *     parameters:
 *       - in: header
 *         name: x-admin-key
 *         required: true
 *         schema: { type: string }
 *       - in: query
 *         name: days
 *         required: false
 *         schema: { type: integer, minimum: 1, maximum: 90, default: 7 }
 *     responses:
 *       200: { description: Aggregated usage metrics }
 *       401: { description: Missing or invalid x-admin-key }
 *       404: { description: Admin endpoint disabled (ADMIN_API_KEY unset) }
 */
router.get('/ai-usage', async (req, res, next) => {
  try {
    const configuredKey = (process.env.ADMIN_API_KEY || '').trim();
    if (!configuredKey) {
      return res.status(404).json({ error: 'Not found.' });
    }

    const providedKey = req.get('x-admin-key') || '';
    if (!keysEqual(providedKey, configuredKey)) {
      return res.status(401).json({ error: 'Unauthorized.' });
    }

    const rawDays = Number.parseInt(String(req.query.days ?? '7'), 10);
    const days = Number.isFinite(rawDays) ? Math.min(90, Math.max(1, rawDays)) : 7;
    const since = new Date(Date.now() - days * 86400000).toISOString();

    const { data: rows, error } = await supabaseAdmin
      .from('ai_usage_log')
      .select('feature, model, priority, outcome, latency_ms, prompt_tokens, completion_tokens, thinking_tokens, created_at')
      .gte('created_at', since)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[admin.aiUsage] DB error:', error.message);
      return res.status(500).json({ error: 'Unable to load AI usage metrics.' });
    }

    const byFeature = {};
    const byOutcome = {};
    let totalCalls = 0;
    let totalPromptTokens = 0;
    let totalCompletionTokens = 0;
    let totalThinkingTokens = 0;

    for (const r of rows || []) {
      totalCalls += 1;
      const feat = r.feature || 'unknown';
      const out = r.outcome || 'unknown';
      byOutcome[out] = (byOutcome[out] || 0) + 1;
      if (!byFeature[feat]) {
        byFeature[feat] = {
          calls: 0,
          ok: 0,
          errors: 0,
          prompt_tokens: 0,
          completion_tokens: 0,
          thinking_tokens: 0,
        };
      }
      byFeature[feat].calls += 1;
      if (out === 'ok') byFeature[feat].ok += 1;
      else byFeature[feat].errors += 1;
      byFeature[feat].prompt_tokens += Number(r.prompt_tokens) || 0;
      byFeature[feat].completion_tokens += Number(r.completion_tokens) || 0;
      byFeature[feat].thinking_tokens += Number(r.thinking_tokens) || 0;

      totalPromptTokens += Number(r.prompt_tokens) || 0;
      totalCompletionTokens += Number(r.completion_tokens) || 0;
      totalThinkingTokens += Number(r.thinking_tokens) || 0;
    }

    return res.status(200).json({
      window_days: days,
      since,
      totals: {
        calls: totalCalls,
        prompt_tokens: totalPromptTokens,
        completion_tokens: totalCompletionTokens,
        thinking_tokens: totalThinkingTokens,
      },
      by_outcome: byOutcome,
      by_feature: byFeature,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
