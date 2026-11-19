import { APIConnectionError, APIConnectionTimeoutError, APIError } from "@anthropic-ai/sdk";

export type ModelAnswerErrorCode = "model_refusal" | "truncated" | "schema_invalid";

/** A model answer that can't be used, from extraction or matching. Fails the message without a retry. */
export class ModelAnswerError extends Error {
  override readonly name = "ModelAnswerError";
  constructor(readonly code: ModelAnswerErrorCode) {
    super(`model answer unusable: ${code}`);
  }
}

/** Stable codes stored in `messages.error_code` (issue 03 plan). */
export const ERROR_CODES = [
  "rate_limited",
  "model_unavailable",
  "network",
  "timeout",
  "auth",
  "bad_request",
  "model_refusal",
  "truncated",
  "schema_invalid",
  "stalled",
  "internal",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export type Classified = { code: ErrorCode; retryable: boolean };

/**
 * Maps a stage failure to a stable code and whether a retry could help. Transient failures
 * (429, 5xx, network, timeout, unknown) retry. Answers that would fail the same way again don't.
 */
export function classifyError(err: unknown): Classified {
  if (err instanceof ModelAnswerError) return { code: err.code, retryable: false };
  // Timeout first: it's a subclass of the connection error.
  if (err instanceof APIConnectionTimeoutError) return { code: "timeout", retryable: true };
  if (err instanceof APIConnectionError) return { code: "network", retryable: true };
  if (err instanceof APIError && typeof err.status === "number") {
    if (err.status === 429) return { code: "rate_limited", retryable: true };
    if (err.status >= 500) return { code: "model_unavailable", retryable: true };
    if (err.status === 401 || err.status === 403) return { code: "auth", retryable: false };
    return { code: "bad_request", retryable: false };
  }
  // With no credential at all, the SDK throws a plain Error before any request, so only its
  // message identifies it (SDK 1.10.0). Retrying can't help until a key is set (D-170).
  if (err instanceof Error && err.message.startsWith("Could not resolve authentication method")) {
    return { code: "auth", retryable: false };
  }
  return { code: "internal", retryable: true };
}

const PLAIN: Record<ErrorCode, string> = {
  rate_limited: "The AI service was busy. Retrying usually works.",
  model_unavailable: "The AI service was down or overloaded. Retrying usually works.",
  network: "Couldn't reach the AI service. Retrying usually works.",
  timeout: "The AI service took too long to answer. Retrying usually works.",
  auth: "The AI service rejected our credentials. Fix the API key, then retry.",
  bad_request: "The AI service rejected the request. Retrying won't help until the cause is fixed.",
  model_refusal: "The AI model declined to process this message.",
  truncated: "The AI model's answer was cut off.",
  schema_invalid: "The AI model's answer wasn't in the expected format, twice.",
  stalled: "The worker stopped while processing this message.",
  internal: "Something went wrong in the pipeline.",
};

/** A plain-language explanation of an error code for the Needs attention strip. */
export function describeErrorCode(code: string): string {
  return (PLAIN as Record<string, string>)[code] ?? "Something went wrong while processing this message.";
}
