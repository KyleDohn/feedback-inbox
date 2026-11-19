"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/ui/components/badge";
import { formatDate, plural } from "@/ui/components/format";
import { PageHeader, QuietLink } from "@/ui/components/page";
import { Empty, ErrorState, Loading } from "@/ui/components/states";
import { SortHeader, Table, Td, Th } from "@/ui/components/table";
import { jsonOrThrow, usePoll } from "@/ui/hooks/use-poll";
import { apiFetch, useRole } from "@/ui/identity/identity";
import { NeedsAttention } from "./needs-attention";
import { peopleBarWidth } from "./people-bar";
import { StatusPicker, type Status } from "./status-picker";
import { SuggestionStatus } from "./suggestion-status";

type Suggestion = {
  id: string;
  title: string;
  status: Status;
  createdBy: "model" | "pm";
  reviewedAt: string | null;
  people: number;
  orgs: number;
  mentions: number;
  votes: number;
  createdAt: string;
};

type Sort = "people" | "orgs" | "mentions" | "newest";

/** A quiet line for messages with no product request. They only move this count. */
function NoRequestLine({ role }: { role: string }) {
  const { data } = usePoll(
    `no-requests:${role}`,
    () => apiFetch("/api/no-requests").then((r) => jsonOrThrow<{ windowDays: number; count: number }>(r)),
  );
  if (!data) return null;
  return (
    <QuietLink href="/pm/no-requests">
      {plural(data.count, "message", "messages")} with no product request in the last {data.windowDays} days
    </QuietLink>
  );
}

/** The thin bar before a people count, scaled to the list's largest. */
export function PeopleBar({ people, max }: { people: number; max: number }) {
  return (
    <svg aria-hidden width="84" height="6" className="shrink-0 overflow-hidden rounded-full">
      <rect width="100%" height="6" className="fill-track" />
      <rect width={`${peopleBarWidth(people, max)}%`} height="6" className="fill-accent" />
    </svg>
  );
}

export function SuggestionList() {
  const [role] = useRole();
  const [sort, setSort] = useState<Sort>("people");
  const { data, error, refresh } = usePoll(
    `suggestions:${sort}:${role}`,
    () => apiFetch(`/api/suggestions?sort=${sort}`).then((r) => jsonOrThrow<{ suggestions: Suggestion[] }>(r)),
  );
  const sortBy = (s: Sort) => ({ active: sort === s, onSort: () => setSort(s) });
  const rows = data?.suggestions ?? [];
  const maxPeople = Math.max(0, ...rows.map((s) => s.people));
  const requests = rows.reduce((n, s) => n + s.mentions, 0);
  const onRoadmap = rows.filter((s) => s.status === "roadmap").length;

  return (
    <>
      <NeedsAttention role={role} />
      <section aria-labelledby="suggestions" className="flex flex-col gap-3">
        <PageHeader
          title={<span id="suggestions">Suggestions</span>}
          aside={
            data && (
              <span className="flex flex-wrap items-baseline gap-x-4">
                {rows.length > 0 && <span>{`${plural(rows.length, "suggestion", "suggestions")} from ${plural(requests, "request", "requests")}`}</span>}
                <Link href="/pm/roadmap" className="font-semibold text-accent">
                  Roadmap ({onRoadmap})
                </Link>
              </span>
            )
          }
        />
        {error && <ErrorState>{error}</ErrorState>}
        {!data && !error && <Loading label="Loading suggestions" />}
        {data && rows.length === 0 && (
          <Empty title="No suggestions yet">Product requests from customer messages are grouped here as they arrive.</Empty>
        )}
        {rows.length > 0 && (
          <Table>
            <thead>
              <tr>
                <SortHeader label="People" {...sortBy("people")} className="w-40" />
                <SortHeader label="Orgs" align="right" {...sortBy("orgs")} />
                <SortHeader label="Mentions" align="right" {...sortBy("mentions")} />
                <Th align="right">+1s</Th>
                <Th>Suggestion</Th>
                <Th>Status</Th>
                <SortHeader label="Created" {...sortBy("newest")} />
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <Td>
                    <span className="flex items-center gap-2.5">
                      <PeopleBar people={s.people} max={maxPeople} />
                      <span className="min-w-6 text-right font-semibold">{s.people}</span>
                    </span>
                  </Td>
                  <Td align="right">{s.orgs}</Td>
                  <Td align="right">{s.mentions}</Td>
                  <Td align="right">{s.votes}</Td>
                  <Td>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Link href={`/pm/suggestions/${s.id}`} className="font-semibold text-ink">
                        {s.title}
                      </Link>
                      {s.createdBy === "model" && !s.reviewedAt && <Badge tone="info">New</Badge>}
                    </span>
                  </Td>
                  <Td>
                    {role === "pm" ? (
                      <StatusPicker compact id={s.id} title={s.title} status={s.status} onChanged={refresh} />
                    ) : (
                      <SuggestionStatus status={s.status} />
                    )}
                  </Td>
                  <Td className="whitespace-nowrap text-md text-muted">{formatDate(s.createdAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        {!error && <NoRequestLine role={role} />}
      </section>
    </>
  );
}

