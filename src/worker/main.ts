// Worker entry point: `pnpm worker`.
import { databaseUrl } from "@/db/client";
import { logInfo } from "@/log";
import { createClaudeClient } from "@/pipeline/claude-client";
import { createBgeEmbedder } from "@/pipeline/embedder";
import { injectFault, parseFaultInject } from "@/pipeline/fault-inject";
import { createClaudeMatcher } from "@/pipeline/claude-matcher";
import { createHaikuExtractor } from "@/pipeline/haiku-extractor";
import { startWorker } from "./worker";

const claude = createClaudeClient();
const fault = parseFaultInject(process.env.FAULT_INJECT);
const stages = injectFault(
  { extractor: createHaikuExtractor(claude.client), embedder: createBgeEmbedder(), matcher: createClaudeMatcher(claude.client) },
  fault,
);
const worker = await startWorker({ databaseUrl: databaseUrl(), ...stages });
logInfo("[worker] started", {
  database: new URL(databaseUrl()).pathname.slice(1),
  claudeCredential: claude.source,
  extractor: stages.extractor.modelId,
  matcher: stages.matcher.modelId,
  faultInject: fault ? `${fault.stage}:${fault.code}` : null,
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    logInfo("[worker] stopping", { signal });
    await worker.stop();
    process.exit(0);
  });
}
