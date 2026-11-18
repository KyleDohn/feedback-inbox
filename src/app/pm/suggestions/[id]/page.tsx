"use client";

import Link from "next/link";
import { use } from "react";
import { apiFetch, useRole } from "@/ui/identity";
import { jsonOrThrow, usePoll } from "@/ui/use-poll";

type Detail = {
  suggestion: { id: string; title: string; status: string; people: number; orgs: number; mentions: number };
  requests: { id: string; title: string; quote: string; matchReason: string | null; assignedBy: "model" | "pm" | null; createdAt: string }[];
};

async function load(id: string): Promise<Detail> {
  const res = await apiFetch(`/api/suggestions/${id}`);
  if (res.status === 404) throw new Error("This suggestion doesn't exist. It may have been merged or emptied.");
  return jsonOrThrow<Detail>(res);
}

/** Read-only view of one suggestion's requests and why each landed here. Issue 08 adds sender, org, channel and the actions. */
export default function SuggestionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [role] = useRole();
  const { data, error } = usePoll(() => load(id), [role, id]);

  return (
    <section>
      <p>
        <Link href="/pm">← Suggestions</Link>
      </p>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p>Loading…</p>}
      {data && !error && (
        <>
          <h1>{data.suggestion.title}</h1>
          <p>
            {data.suggestion.people} {data.suggestion.people === 1 ? "person" : "people"} · {data.suggestion.orgs}{" "}
            {data.suggestion.orgs === 1 ? "org" : "orgs"} · {data.suggestion.mentions}{" "}
            {data.suggestion.mentions === 1 ? "mention" : "mentions"} · {data.suggestion.status}
          </p>
          <table>
            <thead>
              <tr>
                <th align="left">Request</th>
                <th align="left">Customer&apos;s words</th>
                <th align="left">Why it&apos;s here</th>
                <th align="left">Received</th>
              </tr>
            </thead>
            <tbody>
              {data.requests.map((r) => (
                <tr key={r.id} style={{ verticalAlign: "top" }}>
                  <td>{r.title}</td>
                  <td>
                    <q>{r.quote}</q>
                  </td>
                  <td>{r.assignedBy === "pm" ? "Placed by the PM" : r.matchReason}</td>
                  <td>{new Date(r.createdAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </section>
  );
}
