import { defineConfig } from "vitest/config";
import path from "node:path";

// Set here rather than in test.env so global setup sees it too.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://inbox:inbox@localhost:5433/inbox_test";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    globalSetup: ["test/global-setup.ts"],
    setupFiles: ["test/setup.ts"],
    // All test files share one real database, so run them one file at a time.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
