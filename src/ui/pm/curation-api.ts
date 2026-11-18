"use client";

import { apiFetch } from "@/ui/identity/identity";

/** Calls to the PM curation endpoints, with failures worded for the PM. */

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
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
  if (res.ok) return res.json() as Promise<T>;
  if (res.status === 403) throw new Error("Only the PM can change suggestions. Switch role under Viewing as.");
  if (res.status === 404) throw new Error("That suggestion or request no longer exists. The page has been refreshed.");
  if (res.status === 409) throw new Error("The roadmap changed elsewhere. It has been refreshed, so try again.");
  throw new Error(`That didn't work (${res.status}). Nothing was changed.`);
}

export type Picked = { id: string; title: string };

export const curation = {
  nearest: (requestIds: string[]) =>
    send<{ suggestions: Picked[] }>("GET", `/api/suggestions/nearest?${requestIds.map((id) => `request_ids=${id}`).join("&")}`),
  all: () => send<{ suggestions: Picked[] }>("GET", "/api/suggestions?sort=people"),
  move: (requestIds: string[], suggestionId: string) =>
    send<{ moved: number; deleted: string[] }>("POST", "/api/requests/move", { request_ids: requestIds, suggestion_id: suggestionId }),
  createWith: (title: string, requestIds: string[]) =>
    send<{ id: string; created: boolean; moved?: number; deleted?: string[] }>("POST", "/api/suggestions", {
      id: crypto.randomUUID(),
      title,
      request_ids: requestIds,
    }),
  merge: (sourceId: string, intoId: string) =>
    send<{ merged: boolean; moved?: number }>("POST", `/api/suggestions/${sourceId}/merge`, { into: intoId }),
  update: (id: string, change: { title?: string; status?: string }) => send("PATCH", `/api/suggestions/${id}`, change),
  review: (id: string) => send("POST", `/api/suggestions/${id}/review`),
  reorder: (ids: string[]) => send("PUT", "/api/roadmap", { ids }),
};
