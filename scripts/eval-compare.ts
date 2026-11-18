// pnpm eval:compare <a.json> <b.json>: metric means, agreement and cost of two eval runs side by side.
import fs from "node:fs";
import { compareResults } from "../src/eval/compare";

const [a, b] = process.argv.slice(2);
if (!a || !b) {
  console.error("usage: pnpm eval:compare <a.json> <b.json>");
  process.exit(1);
}
const read = (f: string) => JSON.parse(fs.readFileSync(f, "utf8"));
const { metrics, configChanges } = compareResults(read(a), read(b));
const fmt = (n: number | null) => (n == null ? "–" : n.toFixed(4));
console.log(`a: ${a}\nb: ${b}\n`);
console.log(`  ${"metric".padEnd(20)} ${"a".padEnd(9)} ${"b".padEnd(9)} change`);
for (const m of metrics) {
  const delta = m.delta == null ? "" : `${m.delta > 0 ? "+" : ""}${m.delta.toFixed(4)}`;
  console.log(`  ${m.name.padEnd(20)} ${fmt(m.a).padEnd(9)} ${fmt(m.b).padEnd(9)} ${delta}`);
}
if (configChanges.length) {
  console.log("\n  config that differs:");
  for (const c of configChanges) console.log(`    ${c.name}: ${JSON.stringify(c.a)} → ${JSON.stringify(c.b)}`);
}
