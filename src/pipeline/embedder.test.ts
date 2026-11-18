import { describe, expect, it } from "vitest";
import { createBgeEmbedder } from "./embedder";

// Uses the real bge-small model (about 130 MB on first download), so it only runs with EMBED_REAL=1.
describe.runIf(process.env.EMBED_REAL === "1")("bge-small embedder (real model)", () => {
  const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);

  it("returns 384-dim unit vectors that put paraphrases closer than unrelated asks", async () => {
    const embedder = createBgeEmbedder();

    const [csv, csvParaphrase, darkMode] = await embedder.embed([
      "Export reports to CSV\nDownload any report as a CSV file.",
      "Download reports as spreadsheets\nGet report data out as a .csv to open in Excel.",
      "Add dark mode\nA dark colour theme for the dashboard.",
    ]);

    for (const v of [csv, csvParaphrase, darkMode]) {
      expect(v).toHaveLength(384);
      expect(dot(v, v)).toBeCloseTo(1, 4);
    }
    expect(dot(csv, csvParaphrase)).toBeGreaterThan(dot(csv, darkMode));
  }, 180_000);
});
