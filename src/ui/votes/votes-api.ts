"use client";

import { apiFetch } from "@/ui/identity/identity";

/** Calls to the vote endpoints (issue 11), with failures worded for sales and the PM. */

export type Org = { id: string; name: string; domain: string };
export type Voter = { id: string; label: string; castByRole: "pm" | "sales" };
export type CastVote = { id: string; personId: string | null; orgId: string | null };
export type VoteCustomer = { orgId: string } | { email: string; name?: string };

/** A rejected cast whose `fields` name what to fix, from the API's 400. */
export class VoteInvalid extends Error {
  constructor(readonly fields: Record<string, string>) {
    super(Object.values(fields)[0] ?? "Check the form and try again.");
  }
}

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  let res: Response;
  try {
    res = await apiFetch(path, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach the server, so nothing was changed. Try again.");
  }
  if (res.ok) return res;
  if (res.status === 400) {
    const json = (await res.json().catch(() => ({}))) as { fields?: Record<string, string> };
    throw new VoteInvalid(json.fields ?? {});
  }
  if (res.status === 403) throw new Error("Only sales, support and the PM can add a +1. Switch role under Viewing as.");
  if (res.status === 404) throw new Error("That suggestion or organization no longer exists. Close this and try again.");
  throw new Error(`That didn't work (${res.status}). Nothing was changed.`);
}

export const votesApi = {
  orgs: async (q: string) => ((await (await send("GET", `/api/orgs?q=${encodeURIComponent(q)}`)).json()) as { orgs: Org[] }).orgs,
  voters: async (suggestionId: string) =>
    ((await (await send("GET", `/api/sales/suggestions/${suggestionId}/votes`)).json()) as { votes: Voter[] }).votes,
  /** `created` is false when that customer had already voted, so nothing changed. */
  cast: async (suggestionId: string, customer: VoteCustomer, note?: string) => {
    const res = await send("POST", `/api/suggestions/${suggestionId}/votes`, { ...customer, ...(note && { note }) });
    return { vote: ((await res.json()) as { vote: CastVote }).vote, created: res.status === 201 };
  },
  remove: async (voteId: string) => {
    await send("DELETE", `/api/votes/${voteId}`);
  },
};
