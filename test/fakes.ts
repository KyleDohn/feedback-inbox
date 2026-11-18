// Test doubles for the pipeline's outside dependencies: Claude and the embedder.
import { createHash } from "node:crypto";
import type { ExtractClient, ExtractParams } from "@/pipeline/haiku-extractor";
import type { Embedder, Extractor } from "@/pipeline/types";

export const EMBEDDING_DIMS = 384;

/** A deterministic unit vector derived from the text, so equal texts embed equally. */
export const fakeEmbedder: Embedder = {
  async embed(texts) {
    return texts.map((text) => {
      const seed = createHash("sha256").update(text).digest();
      const v = Array.from({ length: EMBEDDING_DIMS }, (_, i) => seed[i % seed.length] - 127.5);
      const norm = Math.hypot(...v);
      return v.map((x) => x / norm);
    });
  },
};

type FakeResponse = {
  stop_reason?: string;
  parsed_output: unknown;
  usage?: { input_tokens: number; output_tokens: number };
};

/** A stand-in Claude client that records each request and replies with the next canned response. */
export function fakeClaude(...responses: FakeResponse[]) {
  const requests: ExtractParams[] = [];
  const client: ExtractClient = {
    messages: {
      async parse(params) {
        requests.push(params);
        const next = responses.length > 1 ? responses.shift()! : responses[0];
        return {
          stop_reason: next.stop_reason ?? "end_turn",
          parsed_output: next.parsed_output,
          usage: next.usage ?? { input_tokens: 900, output_tokens: 120 },
        };
      },
    },
  };
  return { client, requests };
}

/** An extractor that treats the whole cleaned body as one request. For tests of later stages. */
export const wholeBodyExtractor: Extractor = {
  modelId: "test/whole-body",
  async extract(cleanBody) {
    const title = cleanBody.split("\n")[0].slice(0, 80);
    return {
      requests: [{ title, summary: cleanBody, quote: cleanBody }],
      noRequestReason: null,
      usage: { inputTokens: 0, outputTokens: 0 },
    };
  },
};
