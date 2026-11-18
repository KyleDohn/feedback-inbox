/** One product request found in a message. */
export type ExtractedRequest = { title: string; summary: string; quote: string };

export type TokenUsage = { inputTokens: number; outputTokens: number };

/** What extraction found in one message: 0..n requests, or a reason there were none. */
export type Extraction = {
  requests: ExtractedRequest[];
  /** Set when `requests` is empty. */
  noRequestReason: string | null;
  usage: TokenUsage;
};

/** Finds the product requests in a message's cleaned, masked text. */
export interface Extractor {
  /** Model and prompt version, stored on each request (e.g. `claude-haiku-5-5/extract.v1`). */
  readonly modelId: string;
  extract(cleanBody: string): Promise<Extraction>;
}

/** Turns texts into unit-length embedding vectors (384 dims for bge-small-en-v1.5). */
export interface Embedder {
  embed(texts: string[]): Promise<number[][]>;
}

export type MatchDecision =
  | { decision: "new"; newTitle: string; reason: string }
  | { decision: "existing"; suggestionId: string; reason: string };

/** Places one request into a suggestion bucket. Issue 05 replaces the pass-through with Sonnet. */
export interface Matcher {
  readonly modelId: string;
  match(request: ExtractedRequest): Promise<MatchDecision>;
}
