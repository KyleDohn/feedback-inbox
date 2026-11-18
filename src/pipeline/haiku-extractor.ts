import type Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { EXTRACT_V1 } from "./prompts/extract.v1";
import type { Extractor } from "./types";

export const EXTRACT_MODEL = "claude-haiku-5-5";
const PROMPT = EXTRACT_V1;
// Extraction is a short, well-specified task. The eval (issue 06) tunes this.
const EFFORT = "low";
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

export type ExtractionErrorCode = "model_refusal" | "truncated" | "schema_invalid";

/** A model answer that can't be used. Issue 03 maps the code to `failed` and Needs attention. */
export class ExtractionError extends Error {
  override readonly name = "ExtractionError";
  constructor(readonly code: ExtractionErrorCode) {
    super(`extraction failed: ${code}`);
  }
}

const OPEN = "<customer_message>";
const CLOSE = "</customer_message>";

/** Wraps the message as delimited data. A closing tag inside the text is defused so it can't end the block early. */
function asDelimitedData(cleanBody: string): string {
  const defused = cleanBody.replace(/<\/?\s*customer_message\s*>/gi, (tag) => tag.replace("<", "‹"));
  return `${OPEN}\n${defused}\n${CLOSE}`;
}

export function createHaikuExtractor(client: ExtractClient): Extractor {
  return {
    modelId: `${EXTRACT_MODEL}/${PROMPT.version}`,
    async extract(cleanBody) {
      const usage = { inputTokens: 0, outputTokens: 0 };
      for (let call = 1; ; call++) {
        const response = await client.messages.parse({
          model: EXTRACT_MODEL,
          max_tokens: MAX_TOKENS,
          system: PROMPT.system,
          messages: [{ role: "user", content: asDelimitedData(cleanBody) }],
          output_config: { effort: EFFORT, format: zodOutputFormat(ExtractionOutput) },
        });
        usage.inputTokens += response.usage.input_tokens;
        usage.outputTokens += response.usage.output_tokens;

        if (response.stop_reason === "refusal") throw new ExtractionError("model_refusal");
        if (response.stop_reason === "max_tokens") throw new ExtractionError("truncated");
        const parsed = ExtractionOutput.safeParse(response.parsed_output);
        if (!parsed.success) {
          if (call < SCHEMA_ATTEMPTS) continue;
          throw new ExtractionError("schema_invalid");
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
