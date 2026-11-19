import { describe, expect, it } from "vitest";
import { APIConnectionError, APIConnectionTimeoutError, APIError } from "@anthropic-ai/sdk";
import { ModelAnswerError } from "./errors";
import { classifyError, describeErrorCode } from "./errors";

const status = (code: number) => APIError.generate(code, { type: "error", error: { type: "x", message: "m" } }, "m", new Headers());

describe("classifyError", () => {
  it.each([
    ["429", status(429), "rate_limited", true],
    ["500", status(500), "model_unavailable", true],
    ["503", status(503), "model_unavailable", true],
    ["529 overloaded", status(529), "model_unavailable", true],
    ["connection error", new APIConnectionError({ message: "down" }), "network", true],
    ["timeout", new APIConnectionTimeoutError(), "timeout", true],
    ["401", status(401), "auth", false],
    ["403", status(403), "auth", false],
    [
      "no credential at all (SDK 1.10.0 message)",
      new Error('Could not resolve authentication method. Expected one of apiKey, authToken, credentials, config, or profile to be set. Or for the "Authorization" header to be explicitly omitted'),
      "auth",
      false,
    ],
    ["400", status(400), "bad_request", false],
    ["413", status(413), "bad_request", false],
    ["refusal", new ModelAnswerError("model_refusal"), "model_refusal", false],
    ["truncated", new ModelAnswerError("truncated"), "truncated", false],
    ["schema invalid", new ModelAnswerError("schema_invalid"), "schema_invalid", false],
    ["anything else", new Error("boom"), "internal", true],
    ["a thrown string", "boom", "internal", true],
  ])("%s → %s", (_, err, code, retryable) => {
    expect(classifyError(err)).toEqual({ code, retryable });
  });
});

describe("describeErrorCode", () => {
  it("explains every code in plain language, and unknown codes generically", () => {
    expect(describeErrorCode("rate_limited")).toMatch(/busy/i);
    expect(describeErrorCode("stalled")).toMatch(/stopped/i);
    expect(describeErrorCode("something-new")).toMatch(/went wrong/i);
  });
});
