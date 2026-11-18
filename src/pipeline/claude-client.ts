import Anthropic, { type ClientOptions } from "@anthropic-ai/sdk";

export type CredentialSource = "api_key" | "auth_token" | "profile";

// OAuth bearer tokens need this beta header on /v1/messages. The SDK adds it itself only
// for profile credentials, not for a token passed as ANTHROPIC_AUTH_TOKEN.
const OAUTH_BETA = "oauth-2025-04-20";

type Env = Record<string, string | undefined>;

// pg-boss is the only retry layer, so one attempt is one model call (D-054). A hung call
// times out as a retryable `timeout` instead of holding the job.
const CALL = { maxRetries: 0, timeout: 60_000 } satisfies ClientOptions;

/**
 * Which credential the Claude client uses, in order: `ANTHROPIC_API_KEY`, then an OAuth bearer
 * token in `ANTHROPIC_AUTH_TOKEN`, then the SDK's own lookup (an `ant auth login` profile,
 * which it refreshes). Empty values count as unset, since compose passes them through empty.
 */
export function claudeClientOptions(env: Env): { source: CredentialSource; options: ClientOptions } {
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (apiKey) return { source: "api_key", options: { apiKey, ...CALL } };
  const authToken = env.ANTHROPIC_AUTH_TOKEN?.trim();
  if (authToken) return { source: "auth_token", options: { authToken, defaultHeaders: { "anthropic-beta": OAUTH_BETA }, ...CALL } };
  return { source: "profile", options: { ...CALL } };
}

/** The Claude client for the worker, plus which kind of credential it uses (never the value). */
export function createClaudeClient(env: Env = process.env): { client: Anthropic; source: CredentialSource } {
  const { source, options } = claudeClientOptions(env);
  return { client: new Anthropic(options), source };
}
