import type { Matcher } from "./types";

/** Walking-skeleton matcher: every request starts a new suggestion. Replaced by the Claude matcher in issue 05. */
export const passThroughMatcher: Matcher = {
  modelId: "pass-through",
  async match(request) {
    return {
      decision: "new",
      newTitle: request.title,
      reason: "pass-through: every request starts a new suggestion",
      usage: { inputTokens: 0, outputTokens: 0 },
    };
  },
};
