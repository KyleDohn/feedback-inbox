"use client";

import { useEffect, useState } from "react";
import { plural } from "@/ui/components/format";
import { Input } from "@/ui/components/field";
import { Listbox } from "@/ui/components/listbox";
import { PageHeader } from "@/ui/components/page";
import { Empty, ErrorState, Loading } from "@/ui/components/states";
import { SortHeader, Table, Td, Th } from "@/ui/components/table";
import { jsonOrThrow, usePoll } from "@/ui/hooks/use-poll";
import { apiFetch, useRole } from "@/ui/identity/identity";
import { PeopleBar } from "@/ui/pm/suggestion-list";
import { SuggestionStatus } from "@/ui/pm/suggestion-status";
import { Button } from "@/ui/components/button";
import { useVoteAction } from "@/ui/votes/vote-drawer";

/** The sales API's allowlisted row: no bodies, quotes, names or emails (PRD Access). */
type Row = { id: string; title: string; status: string; roadmapPosition: number | null; people: number; orgs: number; mentions: number; votes: number };
type Data = { suggestions: Row[]; roadmap: Row[] };
type Sort = "people" | "orgs" | "mentions" | "newest";

const SORTS: { value: Sort; label: string }[] = [
  { value: "people", label: "Most people" },
  { value: "orgs", label: "Most orgs" },
  { value: "mentions", label: "Most mentions" },
  { value: "newest", label: "Newest" },
];

type OnVote = (row: Row) => void;

/** The row's +1 button, which opens the vote drawer. */
function PlusOne({ row, onVote }: { row: Row; onVote: OnVote }) {
  return (
    <Button variant="ghost" className="min-h-0 px-2 py-0.5 text-sm" aria-label={`+1 ${row.title} for a customer`} onClick={() => onVote(row)}>
      +1
    </Button>
  );
}

/** `value`, once it has stopped changing for `ms`. */
function useSettled(value: string, ms = 250) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return settled;
}

function RoadmapSection({ rows, onVote }: { rows: Row[]; onVote: OnVote }) {
  return (
    <section aria-labelledby="sales-roadmap" className="flex flex-col gap-3">
      <PageHeader title={<span id="sales-roadmap">On the roadmap</span>} aside={rows.length > 0 ? plural(rows.length, "suggestion", "suggestions") : undefined}>
        <p className="m-0">What the product team has committed to, in the order they plan to build it.</p>
      </PageHeader>
      {rows.length === 0 ? (
        <Empty title="Nothing on the roadmap yet">When the product team commits to a suggestion, it appears here.</Empty>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th className="w-12">#</Th>
              <Th>Suggestion</Th>
              <Th align="right">People</Th>
              <Th align="right">Orgs</Th>
              <Th align="right">Mentions</Th>
              <Th align="right">+1s</Th>
              <Th className="w-16">
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s, i) => (
              <tr key={s.id}>
                <Td className="font-semibold text-muted">{i + 1}</Td>
                <Td className="font-semibold">{s.title}</Td>
                <Td align="right" className="font-semibold">{s.people}</Td>
                <Td align="right">{s.orgs}</Td>
                <Td align="right">{s.mentions}</Td>
                <Td align="right">{s.votes}</Td>
                <Td align="right">
                  <PlusOne row={s} onVote={onVote} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </section>
  );
}

/** What's been requested, how often, and its status, with a +1 for a customer on each row. Rows don't open, since the detail is customers' words. */
export function SalesView() {
  const [role] = useRole();
  const [sort, setSort] = useState<Sort>("people");
  const [text, setText] = useState("");
  const q = useSettled(text.trim());
  const { data: fresh, error, refresh } = usePoll(`sales-suggestions:${sort}:${q}:${role}`, () =>
    apiFetch(`/api/sales/suggestions?sort=${sort}${q ? `&q=${encodeURIComponent(q)}` : ""}`).then((r) => jsonOrThrow<Data>(r)),
  );
  // Keep the last answer on screen while a new sort or search loads, so typing doesn't flash "Loading".
  const [last, setLast] = useState<Data | undefined>(undefined);
  if (fresh && fresh !== last) setLast(fresh);
  const data = fresh ?? last;
  const sortBy = (s: Sort) => ({ active: sort === s, onSort: () => setSort(s) });
  const rows = data?.suggestions ?? [];
  const maxPeople = Math.max(0, ...rows.map((s) => s.people));

  const vote = useVoteAction(refresh);
  const onVote = (row: Row) => vote.open({ id: row.id, title: row.title });

  if (!data) return error ? <ErrorState>{error}</ErrorState> : <Loading label="Loading requested features" />;

  return (
    <>
      {error && <ErrorState>{error}</ErrorState>}
      <RoadmapSection rows={data.roadmap} onVote={onVote} />
      <section aria-labelledby="sales-all" className="flex flex-col gap-3">
        <PageHeader title={<span id="sales-all">All requests</span>} aside={plural(rows.length, "suggestion", "suggestions")}>
          <p className="m-0">Every product request customers have made, grouped and counted. Customers&apos; own words and contacts stay with the product team.</p>
        </PageHeader>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="w-full max-w-form">
            <Input type="search" aria-label="Search suggestions" placeholder="Search suggestions" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <span className="flex items-center gap-2 whitespace-nowrap text-md text-muted">
            <span aria-hidden>Sort by</span>
            <Listbox label="Sort by" value={sort} options={SORTS} inline className="text-ink" onChange={setSort} />
          </span>
        </div>
        {rows.length === 0 ? (
          q ? (
            <Empty title="No matches">No suggestion title contains &ldquo;{q}&rdquo;.</Empty>
          ) : (
            <Empty title="No requests yet">Product requests from customer messages are grouped here as they arrive.</Empty>
          )
        ) : (
          <Table>
            <thead>
              <tr>
                <SortHeader label="People" {...sortBy("people")} className="w-40" />
                <SortHeader label="Orgs" align="right" {...sortBy("orgs")} />
                <SortHeader label="Mentions" align="right" {...sortBy("mentions")} />
                <Th align="right">+1s</Th>
                <Th>Suggestion</Th>
                <Th>Status</Th>
                <Th className="w-16">
                  <span className="sr-only">Actions</span>
                </Th>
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
                  <Td className="font-semibold">{s.title}</Td>
                  <Td>
                    <SuggestionStatus status={s.status} />
                  </Td>
                  <Td align="right">
                    <PlusOne row={s} onVote={onVote} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>
      {vote.drawer}
    </>
  );
}
