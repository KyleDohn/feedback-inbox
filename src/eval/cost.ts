/** US dollars per million tokens, first-party API list prices (claude-api skill, cached 2026-11-03). */
export type Price = { input: number; output: number };

// Haiku 5.5's price holds for prompts up to 100K tokens; the eval's prompts are a few thousand.
export const PRICES: Record<string, Price> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-opus-5-5": { input: 4, output: 20 },
};

/** The model part of a `modelId` such as `claude-haiku-5-5/extract.v1`. */
export const modelOf = (modelId: string) => modelId.split("/").slice(0, -1).join("/") || modelId;

export function priceFor(modelId: string, prices: Record<string, Price>): Price {
  const price = prices[modelId] ?? prices[modelOf(modelId)];
  if (!price) throw new Error(`No price for ${modelId}. Add it to src/eval/cost.ts before running the eval.`);
  return price;
}

export function costUsd(usage: { inputTokens: number; outputTokens: number }, price: Price): number {
  return (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1_000_000;
}
