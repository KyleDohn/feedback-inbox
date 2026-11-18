// Worker entry point: `pnpm worker`.
import { databaseUrl } from "@/db/client";
import { logInfo } from "@/log";
import { createClaudeClient } from "@/pipeline/claude-client";
import { createBgeEmbedder } from "@/pipeline/embedder";
import { createHaikuExtractor } from "@/pipeline/haiku-extractor";
import { passThroughMatcher } from "@/pipeline/pass-through";
import { startWorker } from "./worker";

const claude = createClaudeClient();
const extractor = createHaikuExtractor(claude.client);
const worker = await startWorker({
  databaseUrl: databaseUrl(),
  extractor,
  embedder: createBgeEmbedder(),
  matcher: passThroughMatcher,
});
logInfo("[worker] started", {
  database: new URL(databaseUrl()).pathname.slice(1),
  claudeCredential: claude.source,
  extractor: extractor.modelId,
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    logInfo("[worker] stopping", { signal });
    await worker.stop();
    process.exit(0);
  });
}
