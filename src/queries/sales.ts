import type { Executor } from "@/db/client";
import { listRoadmap, listSuggestions, type SuggestionSort } from "./suggestions";

/**
 * What sales and support may see of a suggestion (PRD Users, Access). An explicit allowlist, so a
 * column added to the PM's list never reaches this role by accident.
 */
export type SalesSuggestion = {
  id: string;
  title: string;
  status: "open" | "roadmap" | "passed";
  roadmapPosition: number | null;
  people: number;
  orgs: number;
  mentions: number;
};

function pick(row: SalesSuggestion): SalesSuggestion {
  const { id, title, status, roadmapPosition, people, orgs, mentions } = row;
  return { id, title, status, roadmapPosition, people, orgs, mentions };
}

/** Every suggestion, sorted by `sort` (default people), and the roadmap in the PM's order. */
export async function listSalesSuggestions(db: Executor, opts: { sort?: SuggestionSort } = {}) {
  const [all, roadmap] = await Promise.all([listSuggestions(db, opts.sort), listRoadmap(db)]);
  return { suggestions: all.map(pick), roadmap: roadmap.map(pick) };
}
