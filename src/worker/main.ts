// Worker entry point: `pnpm worker`.
import { databaseUrl } from "@/db/client";
import { passThroughExtractor, passThroughMatcher } from "@/pipeline/pass-through";
import { startWorker } from "./worker";

const worker = await startWorker({
  databaseUrl: databaseUrl(),
  extractor: passThroughExtractor,
  matcher: passThroughMatcher,
});
console.log("[worker] started", { database: new URL(databaseUrl()).pathname.slice(1) });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    console.log("[worker] stopping", { signal });
    await worker.stop();
    process.exit(0);
  });
}
