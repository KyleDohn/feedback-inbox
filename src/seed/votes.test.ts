import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { getDb } from "@/db/client";
import { getSuggestion, listSuggestions } from "@/queries/suggestions";
import { listVotes } from "@/votes/votes";
import { loadSnapshot, type Snapshot } from "./snapshot";
import { loadSeedVotes, type SeedVotes } from "./votes";

const snapshot = () => JSON.parse(fs.readFileSync("seed/snapshot.json", "utf8")) as Snapshot;
const seedVotes = () => JSON.parse(fs.readFileSync("seed/votes.json", "utf8")) as SeedVotes;

async function byTitle(title: string) {
  const s = (await listSuggestions(getDb())).find((x) => x.title === title);
  return (await getSuggestion(getDb(), s!.id))!;
}

describe("loadSeedVotes", () => {
  it("adds seed/votes.json to the real snapshot without changing the counts the demo script quotes", async () => {
    await loadSnapshot(getDb(), snapshot());
    const quoted = ["Export reports to spreadsheet format", "Post real-time alerts to chat channels", "Send webhooks on shipment delivery", "Add dark mode theme to dashboard", "Add single sign-on login via identity provider"];
    const before = await Promise.all(quoted.map(byTitle));

    await loadSeedVotes(getDb(), seedVotes());

    const after = await Promise.all(quoted.map(byTitle));
    expect(after.map(({ people, orgs, mentions }) => ({ people, orgs, mentions }))).toEqual(
      before.map(({ people, orgs, mentions }) => ({ people, orgs, mentions })),
    );
    expect((await listSuggestions(getDb())).reduce((n, s) => n + s.votes, 0)).toBe(4);
    expect(await byTitle("Bulk edit shipment dates")).toMatchObject({ people: 3, orgs: 4, votes: 1 });
    const currencies = await byTitle("Display costs in multiple currencies");
    expect(await listVotes(getDb(), currencies.id)).toMatchObject([{ orgName: "Quillmart", castByRole: "pm", note: expect.stringContaining("renewal") }]);
  });

  it.each([
    [{ suggestion: "No such suggestion", org: "quillmart.example", role: "sales" }, /No such suggestion/],
    [{ suggestion: "Bulk edit shipment dates", org: "nowhere.example", role: "sales" }, /nowhere\.example/],
    [{ suggestion: "Bulk edit shipment dates", email: "nobody@nowhere.example", role: "sales" }, /nobody@nowhere\.example/],
  ] as const)("throws on a key that doesn't resolve (%o), adding no votes", async (vote, message) => {
    await loadSnapshot(getDb(), snapshot());

    await expect(loadSeedVotes(getDb(), { votes: [seedVotes().votes[0], vote] })).rejects.toThrow(message);
    expect((await listSuggestions(getDb())).reduce((n, s) => n + s.votes, 0)).toBe(0);
  });
});
