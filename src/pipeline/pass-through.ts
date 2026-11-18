import type { Matcher } from "./types";

/** Walking-skeleton matcher: every request starts a new suggestion. */
export const passThroughMatcher: Matcher = {
  modelId: "pass-through",
  async match(request) {
    return { decision: "new", newTitle: request.title, reason: "pass-through: every request starts a new suggestion" };
  },
};
