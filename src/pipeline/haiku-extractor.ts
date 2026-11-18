import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { getPrompt } from "./prompts";
import { ModelAnswerError } from "./errors";
import type { Extractor } from "./types";

export const EXTRACT_MODEL = "claude-haiku-5-5";
// Extraction is a short, well-specified task (D-036). The eval tunes this through the options.
const DEFAULT_EFFORT = "low";
// Thinking counts toward max_tokens, so leave headroom over the small JSON answer.
const MAX_TOKENS = 16_000;
const NO_REQUEST_DEFAULT = "No product request found.";
// An answer that doesn't fit the schema is asked for once more before it fails.
const SCHEMA_ATTEMPTS = 2;

const ExtractionOutput = z.object({
  requests: z.array(z.object({ title: z.string(), summary: z.string(), quote: z.string() })),
  no_request_reason: z.string().nullable(),
});

export type ExtractParams = Anthropic.MessageCreateParamsNonStreaming;

/** The slice of the Anthropic client the extractor uses, so tests can pass a fake. */
export type ExtractClient = {
  messages: {
    parse(params: ExtractParams): PromiseLike<{
      stop_reason: string | null;
      parsed_output: unknown;
      usage: { input_tokens: number; output_tokens: number };
    }>;
  };
};

const OPEN = "<customer_message>";
const CLOSE = "</customer_message>";

/** Wraps the message as delimited data. A closing tag inside the text is defused so it can't end the block early. */
function asDelimitedData(cleanBody: string): string {
  const defused = cleanBody.replace(/<\/?\s*customer_message\s*>/gi, (tag) => tag.replace("<", "‹"));
  return `${OPEN}\n${defused}\n${CLOSE}`;
}

export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
export type ExtractorOptions = { model?: string; effort?: Effort; prompt?: string };

export function createHaikuExtractor(
  client: ExtractClient,
  { model = EXTRACT_MODEL, effort = DEFAULT_EFFORT, prompt: version }: ExtractorOptions = {},
): Extractor {
  const prompt = getPrompt("extract", version);
  return {
    modelId: `${model}/${prompt.version}`,
    async extract(cleanBody) {
      const usage = { inputTokens: 0, outputTokens: 0 };
      for (let call = 1; ; call++) {
        const response = await client.messages.parse({
          model,
          max_tokens: MAX_TOKENS,
          system: prompt.system,
          messages: [{ role: "user", content: asDelimitedData(cleanBody) }],
          output_config: { effort, format: zodOutputFormat(ExtractionOutput) },
        });
        usage.inputTokens += response.usage.input_tokens;
        usage.outputTokens += response.usage.output_tokens;

        if (response.stop_reason === "refusal") throw new ModelAnswerError("model_refusal");
        if (response.stop_reason === "max_tokens") throw new ModelAnswerError("truncated");
        const parsed = ExtractionOutput.safeParse(response.parsed_output);
        if (!parsed.success) {
          if (call < SCHEMA_ATTEMPTS) continue;
          throw new ModelAnswerError("schema_invalid");
        }

        const { requests, no_request_reason } = parsed.data;
        return {
          requests,
          noRequestReason: requests.length === 0 ? no_request_reason?.trim() || NO_REQUEST_DEFAULT : null,
          usage,
        };
      }
    },
  };
}
