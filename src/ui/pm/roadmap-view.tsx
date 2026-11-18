"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/ui/components/button";
import { plural } from "@/ui/components/format";
import { BackLink, PageHeader } from "@/ui/components/page";
import { Empty, ErrorState, Loading } from "@/ui/components/states";
import { Table, Td, Th } from "@/ui/components/table";
import { useToast } from "@/ui/components/toast";
import { jsonOrThrow, usePoll } from "@/ui/hooks/use-poll";
import { apiFetch, useRole } from "@/ui/identity/identity";
import { curation } from "./curation-api";

type RoadmapItem = { id: string; title: string; roadmapPosition: number; people: number; orgs: number; mentions: number };

function Arrow({ up }: { up?: boolean }) {
  return (
    <svg aria-hidden width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d={up ? "M3 7.5 6 4.5 9 7.5" : "M3 4.5 6 7.5 9 4.5"} />
    </svg>
  );
}

/** Roadmap suggestions in order, with up/down buttons to reorder them. */
export function RoadmapView() {
  const [role] = useRole();
  const toast = useToast();
  const { data, error, refresh } = usePoll(`roadmap:${role}`, () =>
    apiFetch("/api/roadmap").then((r) => jsonOrThrow<{ suggestions: RoadmapItem[] }>(r)),
  );
  // While a reorder is saving, show the new order straight away.
  const [pending, setPending] = useState<RoadmapItem[] | null>(null);
  const rows = pending ?? data?.suggestions ?? [];

  async function shift(index: number, by: -1 | 1) {
    const next = [...rows];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    setPending(next);
    try {
      await curation.reorder(next.map((s) => s.id));
    } catch (e) {
      toast((e as Error).message, "error");
    }
    refresh();
    setPending(null);
  }

  return (
    <>
      <BackLink href="/pm">Back to suggestions</BackLink>
      <PageHeader title="Roadmap" aside={rows.length > 0 ? plural(rows.length, "suggestion", "suggestions") : undefined}>
        <p className="m-0">Suggestions you&apos;ve committed to, in the order you plan to build them.</p>
      </PageHeader>
      {error && <ErrorState>{error}</ErrorState>}
      {!data && !error && <Loading label="Loading roadmap" />}
      {data && rows.length === 0 && (
        <Empty title="Nothing on the roadmap yet">Set a suggestion&apos;s status to Roadmap and it joins the end of this list.</Empty>
      )}
      {rows.length > 0 && (
        <Table>
          <thead>
            <tr>
              <Th className="w-12">#</Th>
              <Th>Suggestion</Th>
              <Th align="right">People</Th>
              <Th align="right">Orgs</Th>
              <Th align="right">Mentions</Th>
              <Th className="w-24">
                <span className="sr-only">Reorder</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s, i) => (
              <tr key={s.id}>
                <Td className="font-semibold text-muted">{i + 1}</Td>
                <Td>
                  <Link href={`/pm/suggestions/${s.id}`} className="font-semibold text-ink">
                    {s.title}
                  </Link>
                </Td>
                <Td align="right" className="font-semibold">{s.people}</Td>
                <Td align="right">{s.orgs}</Td>
                <Td align="right">{s.mentions}</Td>
                <Td>
                  <span className="flex justify-end gap-1">
                    <Button variant="ghost" className="min-h-0 px-2 py-1 disabled:border-transparent" aria-label={`Move "${s.title}" up`} disabled={i === 0 || !!pending} onClick={() => shift(i, -1)}>
                      <Arrow up />
                    </Button>
                    <Button variant="ghost" className="min-h-0 px-2 py-1 disabled:border-transparent" aria-label={`Move "${s.title}" down`} disabled={i === rows.length - 1 || !!pending} onClick={() => shift(i, 1)}>
                      <Arrow />
                    </Button>
                  </span>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
