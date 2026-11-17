import type { Extractor, Matcher } from "./types";

const TITLE_LENGTH = 80;

function titleFrom(text: string): string {
  const firstLine = text.trim().split("\n")[0].trim();
  return firstLine.length <= TITLE_LENGTH ? firstLine : `${firstLine.slice(0, TITLE_LENGTH - 1).trimEnd()}…`;
}

/** Walking-skeleton extractor: the whole message is one request. */
export const passThroughExtractor: Extractor = {
  modelId: "pass-through",
  async extract(cleanBody) {
    return [{ title: titleFrom(cleanBody), summary: cleanBody, quote: cleanBody }];
  },
};

/** Walking-skeleton matcher: every request starts a new suggestion. */
export const passThroughMatcher: Matcher = {
  modelId: "pass-through",
  async match(request) {
    return { decision: "new", newTitle: request.title, reason: "pass-through: every request starts a new suggestion" };
  },
};
