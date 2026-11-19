import Anthropic, { type ClientOptions } from "@anthropic-ai/sdk";
import { defaultCredentials } from "@anthropic-ai/sdk/lib/credentials/credential-chain";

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

/**
 * Which credential the worker really has, for its startup log. `profile` from
 * `claudeClientOptions` only means "let the SDK look", so this asks the SDK's own lookup and
 * reports `none` when it finds nothing. Then every message would fail as `auth` (D-172).
 */
export async function resolveCredentialSource(
  env: Env = process.env,
  findProfile: () => Promise<boolean> = sdkFindsProfile,
): Promise<CredentialSource | "none"> {
  const { source } = claudeClientOptions(env);
  if (source !== "profile") return source;
  return (await findProfile()) ? "profile" : "none";
}

// Resolves without sending a request: building a profile's token provider is lazy.
async function sdkFindsProfile(): Promise<boolean> {
  try {
    return (await defaultCredentials({ baseURL: "https://api.anthropic.com", fetch: globalThis.fetch })) != null;
  } catch {
    // A named profile that can't be loaded is no usable credential either, so the warning shows.
    return false;
  }
}
