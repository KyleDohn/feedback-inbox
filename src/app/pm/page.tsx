"use client";

import Link from "next/link";
import { useState } from "react";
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

type Suggestion = {
  id: string;
  title: string;
  status: string;
  createdBy: "model" | "pm";
  reviewedAt: string | null;
  people: number;
  orgs: number;
  mentions: number;
  createdAt: string;
};

type Sort = "people" | "orgs" | "mentions" | "newest";

/** A column header that sorts the list by its column. The active one is marked. */
function SortHeader({ sort, current, onSort, label, align }: { sort: Sort; current: Sort; onSort: (s: Sort) => void; label: string; align: "left" | "right" }) {
  const active = sort === current;
  return (
    <th align={align} aria-sort={active ? "descending" : "none"}>
      <button
        type="button"
        onClick={() => onSort(sort)}
        style={{ all: "unset", cursor: "pointer", fontWeight: active ? 700 : 400, textDecoration: active ? "underline" : "none" }}
      >
        {label}
        {active && " ↓"}
      </button>
    </th>
  );
}

/** "New": the model created it and the PM hasn't reviewed it yet. */
function NewBadge() {
  return (
    <span style={{ marginLeft: 8, padding: "0 6px", borderRadius: 4, background: "#e6f0ff", color: "#1a4fa0", fontSize: "0.8em" }}>
      New
    </span>
  );
}

export default function PmPage() {
  const [role] = useRole();
  const [sort, setSort] = useState<Sort>("people");
  const { data, error } = usePoll(
    () => apiFetch(`/api/suggestions?sort=${sort}`).then((r) => jsonOrThrow<{ suggestions: Suggestion[] }>(r)),
    [role, sort],
  );
  const header = { current: sort, onSort: setSort };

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
              <SortHeader {...header} sort="people" label="People" align="right" />
              <SortHeader {...header} sort="orgs" label="Orgs" align="right" />
              <SortHeader {...header} sort="mentions" label="Mentions" align="right" />
              <th align="left">Status</th>
              <SortHeader {...header} sort="newest" label="Created" align="left" />
            </tr>
          </thead>
          <tbody>
            {data.suggestions.map((s) => (
              <tr key={s.id}>
                <td>
                  <Link href={`/pm/suggestions/${s.id}`}>{s.title}</Link>
                  {s.createdBy === "model" && !s.reviewedAt && <NewBadge />}
                </td>
                <td align="right">{s.people}</td>
                <td align="right">{s.orgs}</td>
                <td align="right">{s.mentions}</td>
                <td>{s.status}</td>
                <td>{new Date(s.createdAt).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!error && <NoRequestLine role={role} />}
    </section>
  );
}
