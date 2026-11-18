"use client";

import Link from "next/link";
import { apiFetch, useRole } from "@/ui/identity";
import { jsonOrThrow, usePoll } from "@/ui/use-poll";
import { NeedsAttention } from "./needs-attention";

type NoRequestCount = { windowDays: number; count: number };

/** A quiet line for messages with no product request. They only move this count. */
function NoRequestLine({ role }: { role: string }) {
  const { data } = usePoll(
    () => apiFetch("/api/no-requests").then((r) => jsonOrThrow<NoRequestCount>(r)),
    [role],
  );
  if (!data) return null;
  return (
    <p style={{ color: "#666", fontSize: "0.9em" }}>
      <Link href="/pm/no-requests" style={{ color: "inherit" }}>
        {data.count} {data.count === 1 ? "message" : "messages"} with no product request in the last {data.windowDays} days
      </Link>
    </p>
  );
}

type Suggestion = { id: string; title: string; status: string; mentions: number; createdAt: string };

export default function PmPage() {
  const [role] = useRole();
  const { data, error } = usePoll(
    () => apiFetch("/api/suggestions").then((r) => jsonOrThrow<{ suggestions: Suggestion[] }>(r)),
    [role],
  );

  return (
    <section>
      <NeedsAttention role={role} />
      <h1>Suggestions</h1>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p>Loading…</p>}
      {data && data.suggestions.length === 0 && <p>No suggestions yet.</p>}
      {data && data.suggestions.length > 0 && (
        <table>
          <thead>
            <tr>
              <th align="left">Title</th>
              <th align="right">Mentions</th>
              <th align="left">Status</th>
            </tr>
          </thead>
          <tbody>
            {data.suggestions.map((s) => (
              <tr key={s.id}>
                <td>{s.title}</td>
                <td align="right">{s.mentions}</td>
                <td>{s.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!error && <NoRequestLine role={role} />}
    </section>
  );
}
