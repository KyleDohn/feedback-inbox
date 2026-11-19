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
  votes: number;
};

function pick(row: SalesSuggestion): SalesSuggestion {
  const { id, title, status, roadmapPosition, people, orgs, mentions, votes } = row;
  return { id, title, status, roadmapPosition, people, orgs, mentions, votes };
}

/**
 * Suggestions sorted by `sort` (default people), filtered to titles containing `q` when given,
 * and the whole roadmap in the PM's order, which `q` doesn't filter.
 */
export async function listSalesSuggestions(db: Executor, opts: { sort?: SuggestionSort; q?: string } = {}) {
  const [all, roadmap] = await Promise.all([listSuggestions(db, opts.sort, { titleContains: opts.q }), listRoadmap(db)]);
  return { suggestions: all.map(pick), roadmap: roadmap.map(pick) };
}
