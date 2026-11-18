// Test doubles for the pipeline's outside dependencies: Claude and the embedder.
import { createHash } from "node:crypto";
import type { ExtractClient, ExtractParams } from "@/pipeline/haiku-extractor";
import type { MatchClient } from "@/pipeline/claude-matcher";
import type { Candidate } from "@/pipeline/candidates";
import type { Embedder, Extractor, MatchDecision, Matcher, MatchRequest } from "@/pipeline/types";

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

/**
 * A stand-in Claude client that records each request and replies with the next canned response.
 * It answers on `messages.parse` (extraction) and `beta.messages.parse` (matching) alike.
 * `P` is the recorded request type, for tests that read fields only one of them has.
 */
export function fakeClaude<P = ExtractParams>(...responses: FakeResponse[]) {
  const requests: P[] = [];
  const parse = async (params: unknown) => {
    requests.push(params as P);
    const next = responses.length > 1 ? responses.shift()! : responses[0];
    return {
      stop_reason: next.stop_reason ?? "end_turn",
      parsed_output: next.parsed_output,
      usage: next.usage ?? { input_tokens: 900, output_tokens: 120 },
    };
  };
  const client: ExtractClient & MatchClient = { messages: { parse }, beta: { messages: { parse } } };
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

type Decide = (request: MatchRequest, candidates: Candidate[]) => MatchDecision;

/** Joins the nearest candidate, as a model would for a paraphrase. */
export const joinNearest: Decide = (_request, candidates) => ({
  decision: "existing",
  suggestionId: candidates[0].suggestionId,
  reason: "same ask as the nearest suggestion",
});

/** A matcher that decides with `decide` (default: join the nearest candidate) and records each call. */
export function fakeMatcher(decide: Decide = joinNearest) {
  const calls: { request: MatchRequest; candidates: Candidate[] }[] = [];
  const matcher: Matcher = {
    modelId: "test/fake-matcher",
    async match(request, candidates) {
      calls.push({ request, candidates });
      return { ...decide(request, candidates), usage: { inputTokens: 0, outputTokens: 0 } };
    },
  };
  return { matcher, calls };
}
