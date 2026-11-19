import { describe, expect, it } from "vitest";
import { claudeClientOptions, resolveCredentialSource } from "./claude-client";

// pg-boss owns retries, so one attempt is one model call, and a hung call times out (issue 03).
const RETRY = { maxRetries: 0, timeout: 60_000 };

describe("claudeClientOptions", () => {
  it("uses the API key when one is set, even alongside a token", () => {
    expect(claudeClientOptions({ ANTHROPIC_API_KEY: "sk-key", ANTHROPIC_AUTH_TOKEN: "tok" })).toEqual({
      source: "api_key",
      options: { apiKey: "sk-key", ...RETRY },
    });
  });

  it("uses an OAuth bearer token with the OAuth beta header when there's no key", () => {
    expect(claudeClientOptions({ ANTHROPIC_API_KEY: " ", ANTHROPIC_AUTH_TOKEN: "tok" })).toEqual({
      source: "auth_token",
      options: { authToken: "tok", defaultHeaders: { "anthropic-beta": "oauth-2025-04-20" }, ...RETRY },
    });
  });

  it("falls back to the SDK's own lookup (an `ant auth login` profile) when neither is set", () => {
    expect(claudeClientOptions({ ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "" })).toEqual({
      source: "profile",
      options: { ...RETRY },
    });
  });
});

describe("resolveCredentialSource", () => {
  const found = async () => true;
  const missing = async () => false;

  it("reports the key or token without looking for a profile", async () => {
    expect(await resolveCredentialSource({ ANTHROPIC_API_KEY: "sk-key" }, missing)).toBe("api_key");
    expect(await resolveCredentialSource({ ANTHROPIC_AUTH_TOKEN: "tok" }, missing)).toBe("auth_token");
  });

  it("reports a profile only when the SDK's lookup finds one", async () => {
    expect(await resolveCredentialSource({ ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "" }, found)).toBe("profile");
  });

  it("reports none when there's no key, no token and no profile", async () => {
    expect(await resolveCredentialSource({ ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "" }, missing)).toBe("none");
  });
});
