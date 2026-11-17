/** One product request found in a message. */
export type ExtractedRequest = { title: string; summary: string; quote: string };

/** Finds the product requests in a message's cleaned text. Issue 02 replaces the pass-through with Haiku. */
export interface Extractor {
  readonly modelId: string;
  extract(cleanBody: string): Promise<ExtractedRequest[]>;
}

export type MatchDecision =
  | { decision: "new"; newTitle: string; reason: string }
  | { decision: "existing"; suggestionId: string; reason: string };

/** Places one request into a suggestion bucket. Issue 05 replaces the pass-through with Sonnet. */
export interface Matcher {
  readonly modelId: string;
  match(request: ExtractedRequest): Promise<MatchDecision>;
}
