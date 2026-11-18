import type Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { Candidate } from "./candidates";
import { ModelAnswerError } from "./errors";
import { getPrompt } from "./prompts";
import type { Matcher, MatchRequest } from "./types";

// Haiku since the issue 06 eval: it tied Sonnet (F1 1.000 on match.v2, 3 runs each) at a 19th of
// the cost and about half the latency. Sonnet stays available as an option.
export const MATCH_MODEL = "claude-haiku-5-5";
// Tuned by the eval through the options.
const DEFAULT_EFFORT = "medium";
// Thinking counts toward max_tokens, so leave headroom over the small JSON answer.
const MAX_TOKENS = 16_000;
// An answer that doesn't fit the schema is asked for once more before it fails.
const SCHEMA_ATTEMPTS = 2;
// On a safety decline, the API re-runs the request on a fallback model it picks by category.
// Only models with a server-side fallback get it; Haiku has none.
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const MODELS_WITH_FALLBACK = new Set<string>(["claude-sonnet-5-5"]);

const MatchOutput = z.object({
  decision: z.enum(["existing", "new"]),
  suggestion_id: z.string().nullable(),
  new_title: z.string().nullable(),
  reason: z.string(),
});

export type MatchParams = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
export type MatchEffort = "low" | "medium" | "high" | "xhigh" | "max";

/** The slice of the Anthropic client the matcher uses, so tests can pass a fake. */
export type MatchClient = {
  beta: {
    messages: {
      parse(params: MatchParams): PromiseLike<{
        stop_reason: string | null;
        parsed_output: unknown;
        usage: { input_tokens: number; output_tokens: number };
      }>;
    };
  };
};

export type MatcherOptions = { model?: string; effort?: MatchEffort; prompt?: string };

/** Angle brackets in the data become look-alikes, so no text can open or close a tag. */
const defuse = (text: string) => text.replace(/</g, "‹").replace(/>/g, "›");

const label = (i: number) => `S${i + 1}`;

/** The request and candidates as delimited data. Candidates carry labels, never suggestion ids. */
function asDelimitedData(request: MatchRequest, candidates: Candidate[]): string {
  const blocks = candidates.map((c, i) => {
    const members = c.members.map((m) => `- ${defuse(m.title)}: ${defuse(m.summary)}`).join("\n");
    return `<candidate label="${label(i)}">\ntitle: ${defuse(c.title)}\nrequests:\n${members}\n</candidate>`;
  });
  return [
    "<new_request>",
    `title: ${defuse(request.title)}`,
    `summary: ${defuse(request.summary)}`,
    `quote: ${defuse(request.quote)}`,
    "</new_request>",
    "",
    ...blocks,
  ].join("\n");
}

/** Places a request into one of the candidates, or a new suggestion, with Claude (PRD Pipeline step 4). */
export function createClaudeMatcher(
  client: MatchClient,
  { model = MATCH_MODEL, effort = DEFAULT_EFFORT, prompt: version }: MatcherOptions = {},
): Matcher {
  const prompt = getPrompt("match", version);
  const fallback = MODELS_WITH_FALLBACK.has(model) ? { betas: [FALLBACK_BETA], fallbacks: "default" as const } : {};
  return {
    modelId: `${model}/${prompt.version}`,
    async match(request, candidates) {
      const usage = { inputTokens: 0, outputTokens: 0 };
      for (let call = 1; ; call++) {
        const response = await client.beta.messages.parse({
          model,
          max_tokens: MAX_TOKENS,
          system: prompt.system,
          thinking: { type: "adaptive" },
          messages: [{ role: "user", content: asDelimitedData(request, candidates) }],
          output_config: { effort, format: betaZodOutputFormat(MatchOutput) },
          ...fallback,
        });
        usage.inputTokens += response.usage.input_tokens;
        usage.outputTokens += response.usage.output_tokens;

        if (response.stop_reason === "refusal") throw new ModelAnswerError("model_refusal");
        if (response.stop_reason === "max_tokens") throw new ModelAnswerError("truncated");
        const decision = toDecision(MatchOutput.safeParse(response.parsed_output).data, candidates);
        if (!decision) {
          if (call < SCHEMA_ATTEMPTS) continue;
          throw new ModelAnswerError("schema_invalid");
        }
        return { ...decision, usage };
      }
    },
  };
}

/** The PM never sees the labels, so any the model mentions in its reason become the suggestion's title. */
function withTitles(reason: string, candidates: Candidate[]): string {
  return reason.replace(/\bS(\d+)\b/g, (labelText, n: string) => {
    const candidate = candidates[Number(n) - 1];
    return candidate ? `"${candidate.title}"` : labelText;
  });
}

/** The answer as a decision, or null when it can't be used: unknown label, missing label or empty title. */
function toDecision(output: z.infer<typeof MatchOutput> | undefined, candidates: Candidate[]) {
  if (!output) return null;
  const reason = withTitles(output.reason.trim(), candidates);
  if (output.decision === "existing") {
    const index = candidates.findIndex((_, i) => label(i) === output.suggestion_id?.trim());
    if (index < 0) return null;
    return { decision: "existing" as const, suggestionId: candidates[index].suggestionId, reason };
  }
  const newTitle = output.new_title?.trim();
  if (!newTitle) return null;
  return { decision: "new" as const, newTitle, reason };
}
