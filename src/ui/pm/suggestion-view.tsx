"use client";

import { CustomerWords } from "@/ui/components/customer-words";
import { formatDate, plural } from "@/ui/components/format";
import { BackLink, PageHeader } from "@/ui/components/page";
import { Panel, PanelRow } from "@/ui/components/panel";
import { Empty, ErrorState, Loading } from "@/ui/components/states";
import { jsonOrThrow, usePoll } from "@/ui/hooks/use-poll";
import { apiFetch, useRole } from "@/ui/identity/identity";
import { SuggestionStatus } from "./suggestion-status";

type Detail = {
  suggestion: { id: string; title: string; status: string; people: number; orgs: number; mentions: number };
  requests: { id: string; title: string; quote: string; matchReason: string | null; assignedBy: "model" | "pm" | null; createdAt: string }[];
};

async function load(id: string): Promise<Detail> {
  const res = await apiFetch(`/api/suggestions/${id}`);
  if (res.status === 404) throw new Error("This suggestion doesn't exist. It may have been merged or emptied.");
  return jsonOrThrow<Detail>(res);
}

/** One suggestion's requests, each led by the customer's words. Issue 08 adds sender, org, channel and the actions. */
export function SuggestionView({ id }: { id: string }) {
  const [role] = useRole();
  const { data, error } = usePoll(() => load(id), [role, id]);

  return (
    <>
      <BackLink href="/pm">Back to suggestions</BackLink>
      {error && <ErrorState>{error}</ErrorState>}
      {!data && !error && <Loading label="Loading suggestion" />}
      {data && !error && (
        <>
          <PageHeader title={data.suggestion.title}>
            <span className="flex flex-wrap items-center gap-2">
              Asked for by <strong className="text-ink">{plural(data.suggestion.people, "person", "people")}</strong> at{" "}
              <strong className="text-ink">{plural(data.suggestion.orgs, "org", "orgs")}</strong>, in{" "}
              {plural(data.suggestion.mentions, "request", "requests")}.
              <SuggestionStatus status={data.suggestion.status} />
            </span>
          </PageHeader>
          {data.requests.length === 0 ? (
            <Empty title="No requests in this suggestion" />
          ) : (
            <Panel as="ol">
              {data.requests.map((r) => (
                <PanelRow key={r.id} className="grid gap-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <span className="font-semibold">{r.title}</span>
                    <span className="whitespace-nowrap text-sm text-muted">{formatDate(r.createdAt)}</span>
                  </div>
                  <CustomerWords quote>{r.quote}</CustomerWords>
                  <details className="text-md text-muted">
                    <summary className="cursor-pointer text-ink">Why it&apos;s here</summary>
                    <p className="m-0 mt-1.5 max-w-prose">{r.assignedBy === "pm" ? "Placed by the PM." : r.matchReason}</p>
                  </details>
                </PanelRow>
              ))}
            </Panel>
          )}
        </>
      )}
    </>
  );
}
