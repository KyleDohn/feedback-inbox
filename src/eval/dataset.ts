import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

const GoldRequest = z.object({ cluster: z.string(), title: z.string(), summary: z.string(), quote: z.string() });
const GoldMessage = z.object({
  source: z.enum(["email", "form"]),
  daysAgo: z.number().int().min(0),
  traps: z.array(z.string()),
  signature: z.array(z.string()).optional(),
  requests: z.array(GoldRequest),
});
const Gold = z.object({
  version: z.literal(1),
  signedOff: z.object({ by: z.string(), at: z.string() }).passthrough().nullable(),
  clusters: z.record(z.string(), z.object({ title: z.string(), note: z.string() })),
  messages: z.record(z.string(), GoldMessage),
});
const Form = z.object({ id: z.string(), name: z.string(), email: z.string(), company: z.string().optional(), body: z.string() });

export type GoldRequest = z.infer<typeof GoldRequest>;
export type FormMessage = Omit<z.infer<typeof Form>, "id">;

type Common = { id: string; daysAgo: number; traps: string[]; gold: GoldRequest[] };
export type DatasetMessage =
  | (Common & { source: "email"; raw: string; signature: string[] })
  | (Common & { source: "form"; form: FormMessage });

export type Dataset = {
  clusters: Record<string, { title: string; note: string }>;
  signedOff: z.infer<typeof Gold>["signedOff"];
  messages: DatasetMessage[];
};

export class DatasetError extends Error {
  constructor(readonly problems: string[]) {
    super(`The eval dataset has ${problems.length} problem(s):\n- ${problems.join("\n- ")}`);
  }
}

/**
 * Reads `eval/dataset`: `gold.json`, `forms.json` and `emails/*.eml`. Checks that every gold
 * entry has its message, every message has a gold entry, every cluster exists and every quote
 * is in its message, and throws a `DatasetError` listing all problems found.
 */
export function loadDataset(dir: string): Dataset {
  const gold = Gold.parse(JSON.parse(fs.readFileSync(path.join(dir, "gold.json"), "utf8")));
  const forms = z.array(Form).parse(JSON.parse(fs.readFileSync(path.join(dir, "forms.json"), "utf8")));
  const problems: string[] = [];

  const formsById = new Map<string, z.infer<typeof Form>>();
  for (const f of forms) {
    if (formsById.has(f.id)) problems.push(`${f.id}: appears twice in forms.json`);
    formsById.set(f.id, f);
    if (!gold.messages[f.id]) problems.push(`${f.id}: in forms.json but not in gold.json`);
  }
  const emailDir = path.join(dir, "emails");
  for (const file of fs.readdirSync(emailDir).filter((f) => f.endsWith(".eml"))) {
    const id = file.slice(0, -4);
    if (!gold.messages[id]) problems.push(`${id}: emails/${file} has no entry in gold.json`);
  }

  const messages: DatasetMessage[] = [];
  for (const [id, g] of Object.entries(gold.messages)) {
    const common = { id, daysAgo: g.daysAgo, traps: g.traps, gold: g.requests };
    let text: string;
    if (g.source === "email") {
      const file = path.join(emailDir, `${id}.eml`);
      if (!fs.existsSync(file)) {
        problems.push(`${id}: no emails/${id}.eml`);
        continue;
      }
      text = fs.readFileSync(file, "utf8");
      messages.push({ ...common, source: "email", raw: text, signature: g.signature ?? [] });
    } else {
      const f = formsById.get(id);
      if (!f) {
        problems.push(`${id}: no entry in forms.json`);
        continue;
      }
      text = f.body;
      messages.push({ ...common, source: "form", form: { name: f.name, email: f.email, company: f.company, body: f.body } });
    }
    g.requests.forEach((r, i) => {
      if (!gold.clusters[r.cluster]) problems.push(`${id}: request ${i + 1} names unknown cluster ${r.cluster}`);
      if (!text.includes(r.quote)) problems.push(`${id}: request ${i + 1} quote isn't in the message`);
    });
  }

  if (problems.length > 0) throw new DatasetError(problems);
  return { clusters: gold.clusters, signedOff: gold.signedOff, messages };
}
