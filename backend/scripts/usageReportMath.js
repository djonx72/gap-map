const MILLION = 1_000_000;

export function summarizeUsage(rows, { students = null, inputRate = null, outputRate = null, now = new Date() } = {}) {
  const byModel = new Map();
  let promptTokens = 0;
  let completionTokens = 0;
  let thinkingTokens = 0;

  for (const row of rows) {
    const prompt = nonNegative(row.prompt_tokens);
    const completion = nonNegative(row.completion_tokens);
    const thinking = nonNegative(row.thinking_tokens);
    const modelName = String(row.model || 'unknown');
    const rateDate = row.created_at ? new Date(row.created_at) : now;
    const rates = ratesFor(modelName, rateDate, inputRate, outputRate);
    const bucket = byModel.get(modelName) || {
      model: modelName,
      calls: 0,
      promptTokens: 0,
      completionTokens: 0,
      thinkingTokens: 0,
      tokens: 0,
      costUsd: rates ? 0 : null,
    };
    bucket.calls += 1;
    bucket.promptTokens += prompt;
    bucket.completionTokens += completion;
    bucket.thinkingTokens += thinking;
    bucket.tokens += prompt + completion + thinking;
    if (rates && bucket.costUsd !== null) {
      bucket.costUsd += ((prompt * rates.input) + ((completion + thinking) * rates.output)) / MILLION;
    } else bucket.costUsd = null;
    byModel.set(modelName, bucket);
    promptTokens += prompt;
    completionTokens += completion;
    thinkingTokens += thinking;
  }

  const models = [...byModel.values()];
  const hasRatesForAllModels = models.every((model) => model.costUsd !== null);
  const totalCost = hasRatesForAllModels ? models.reduce((sum, model) => sum + model.costUsd, 0) : null;
  const validStudentCount = Number.isInteger(students) && students > 0;

  return {
    calls: rows.length,
    promptTokens,
    completionTokens,
    thinkingTokens,
    models,
    totalCostUsd: totalCost,
    cohortAverageCostUsd: totalCost !== null && validStudentCount ? totalCost / students : null,
  };
}

function ratesFor(model, now, inputOverride, outputOverride) {
  if (inputOverride !== null && outputOverride !== null) {
    return { input: inputOverride, output: outputOverride };
  }
  if (model !== 'gemini-3.8-flash') return null;
  const switchDate = new Date('2027-01-01T00:00:00Z');
  return now < switchDate
    ? { input: 0.75, output: 3.75 }
    : { input: 1.5, output: 7.5 };
}

function nonNegative(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
