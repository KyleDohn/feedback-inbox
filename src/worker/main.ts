// Worker entry point: `pnpm worker`.
import { databaseUrl } from "@/db/client";
import { logError, logInfo } from "@/log";
import { createClaudeClient, resolveCredentialSource } from "@/pipeline/claude-client";
import { createBgeEmbedder } from "@/pipeline/embedder";
import { injectFault, parseFaultInject } from "@/pipeline/fault-inject";
import { createClaudeMatcher } from "@/pipeline/claude-matcher";
import { createHaikuExtractor } from "@/pipeline/haiku-extractor";
import { startWorker } from "./worker";

const claude = createClaudeClient();
const claudeCredential = await resolveCredentialSource();
const fault = parseFaultInject(process.env.FAULT_INJECT);
const stages = injectFault(
  { extractor: createHaikuExtractor(claude.client), embedder: createBgeEmbedder(), matcher: createClaudeMatcher(claude.client) },
  fault,
);
const worker = await startWorker({ databaseUrl: databaseUrl(), ...stages });
logInfo("[worker] started", {
  database: new URL(databaseUrl()).pathname.slice(1),
  claudeCredential,
  extractor: stages.extractor.modelId,
  matcher: stages.matcher.modelId,
  faultInject: fault ? `${fault.stage}:${fault.code}` : null,
});
// Keep running: each message then fails visibly in Needs attention as `auth`, and Retry
// works once a key is set (D-172).
if (claudeCredential === "none") {
  logError("[worker] no Claude credential", {
    fix: "Set ANTHROPIC_API_KEY in .env, then restart the worker. Until then every message fails as auth.",
  });
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    logInfo("[worker] stopping", { signal });
    await worker.stop();
    process.exit(0);
  });
}
