"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/ui/components/button";
import { CustomerWords } from "@/ui/components/customer-words";
import { cx } from "@/ui/components/cx";
import { Input } from "@/ui/components/field";
import { formatDate, plural } from "@/ui/components/format";
import { Listbox } from "@/ui/components/listbox";
import { BackLink, PageHeader } from "@/ui/components/page";
import { Panel, PanelRow } from "@/ui/components/panel";
import { Empty, ErrorState, Loading } from "@/ui/components/states";
import { useToast } from "@/ui/components/toast";
import { jsonOrThrow, usePoll } from "@/ui/hooks/use-poll";
import { apiFetch, useRole } from "@/ui/identity/identity";
import { useVoteAction } from "@/ui/votes/vote-drawer";
import { votesApi } from "@/ui/votes/votes-api";
import { curation } from "./curation-api";
import { MergeDrawer, MoveDrawer, type MoveDone } from "./curation-drawers";
import { sortRequests, type RequestSort } from "./request-sort";
import { SenderLine } from "./sender-line";
import { StatusPicker, type Status } from "./status-picker";


export type DetailRequest = {
  id: string;
  title: string;
  quote: string;
  matchReason: string | null;
  assignedBy: "model" | "pm" | null;
  senderName: string;
  org: string | null;
  channel: "email" | "form";
  receivedAt: string;
};

export type DetailVote = {
  id: string;
  personName: string | null;
  personEmail: string | null;
  orgName: string | null;
  castByRole: "pm" | "sales";
  note: string | null;
  createdAt: string;
};

type Detail = {
  suggestion: { id: string; title: string; status: Status; people: number; orgs: number; mentions: number; votes: number };
  requests: DetailRequest[];
  votes: DetailVote[];
};

/** "Jo Park, Initech", "Acme" for an org vote, or the email when nothing else is known. */
function voterLabel(v: DetailVote) {
  if (!v.personName) return v.orgName ?? "A customer";
  return v.orgName ? `${v.personName}, ${v.orgName}` : v.personName;
}

/** Customers' +1s added by sales or the PM, each removable. */
function VotesSection({ votes, onRemove }: { votes: DetailVote[]; onRemove: (v: DetailVote) => void }) {
  return (
    <section aria-labelledby="votes" className="grid gap-2">
      <h2 id="votes" className="m-0 text-sm font-semibold text-muted uppercase">
        +1s from sales and the PM
      </h2>
      <Panel as="ul">
        {votes.map((v) => (
          <PanelRow key={v.id} className="flex items-baseline justify-between gap-3">
            <div className="grid min-w-0 gap-0.5">
              <span>
                <span className="font-semibold">+1 · {voterLabel(v)}</span>{" "}
                <span className="text-muted">(via {v.castByRole === "pm" ? "PM" : "sales"})</span>
              </span>
              {v.personEmail && <span className="text-sm text-muted">{v.personEmail}</span>}
              {v.note && <p className="m-0 max-w-prose text-md text-muted">{v.note}</p>}
            </div>
            <span className="flex items-baseline gap-2">
              <span className="whitespace-nowrap text-sm text-muted">{formatDate(v.createdAt)}</span>
              <Button variant="ghost" className="min-h-0 px-2 py-0.5 text-sm" aria-label={`Remove +1 for ${voterLabel(v)}`} onClick={() => onRemove(v)}>
                ×
              </Button>
            </span>
          </PanelRow>
        ))}
      </Panel>
    </section>
  );
}

async function load(id: string): Promise<Detail> {
  const res = await apiFetch(`/api/suggestions/${id}`);
  if (res.status === 404) throw new Error("This suggestion doesn't exist. It may have been merged or emptied.");
  return jsonOrThrow<Detail>(res);
}

const SORT_OPTIONS: { value: RequestSort; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "sender", label: "By sender" },
  { value: "org", label: "By org" },
];

/** The rename form that stands in for the title while the PM edits it. */
function RenameForm({ title, onRename, onDone }: { title: string; onRename: (t: string) => Promise<boolean>; onDone: () => void }) {
  const [draft, setDraft] = useState(title);
  const [busy, setBusy] = useState(false);
  const clean = draft.trim();

  async function save() {
    if (clean === title) return onDone();
    setBusy(true);
    const ok = await onRename(clean);
    setBusy(false);
    if (ok) onDone();
  }
  return (
    <form
      className="flex w-full flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (clean && !busy) void save();
      }}
    >
      <Input
        autoFocus
        aria-label="Suggestion title"
        maxLength={200}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onDone()}
        className="max-w-title flex-1 text-lg font-semibold"
      />
      <Button type="submit" variant="primary" disabled={!clean || busy}>
        Save
      </Button>
      <Button variant="ghost" onClick={onDone}>
        Cancel
      </Button>
    </form>
  );
}

/** One suggestion's requests, each led by the customer's words, with the PM's curation actions. */
export function SuggestionView({ id }: { id: string }) {
  const [role] = useRole();
  const router = useRouter();
  const toast = useToast();
  const { data, error, refresh } = usePoll(`suggestion:${id}:${role}`, () => load(id));
  const [sort, setSort] = useState<RequestSort>("newest");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [moving, setMoving] = useState<string[] | null>(null);
  const [merging, setMerging] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const vote = useVoteAction(refresh);

  // Opening the suggestion marks it reviewed, which clears its New badge.
  useEffect(() => {
    if (role === "pm") curation.review(id).catch(() => {});
  }, [id, role]);

  const rows = useMemo(() => (data ? sortRequests(data.requests, sort) : []), [data, sort]);
  // Drop selections for requests that have left (moved by another tab, or merged).
  const live = new Set(rows.map((r) => r.id));
  const picked = [...selected].filter((r) => live.has(r));

  async function act(run: () => Promise<unknown>, success: string): Promise<boolean> {
    try {
      await run();
      toast(success);
      refresh();
      return true;
    } catch (e) {
      toast((e as Error).message, "error");
      refresh();
      return false;
    }
  }

  function moved(done: MoveDone) {
    setMoving(null);
    setSelected(new Set());
    const what = `Moved ${plural(done.moved, "request", "requests")} to "${done.targetTitle}".`;
    if (done.deleted.includes(id)) {
      toast(`${what} "${data?.suggestion.title}" was empty and has been removed.`);
      router.push("/pm");
    } else {
      toast(what);
      refresh();
    }
  }

  const toggle = (rid: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(rid)) next.delete(rid);
      else next.add(rid);
      return next;
    });

  return (
    <>
      <BackLink href="/pm">Back to suggestions</BackLink>
      {error && <ErrorState>{error}</ErrorState>}
      {!data && !error && <Loading label="Loading suggestion" />}
      {data && !error && (
        <>
          {renaming && (
            <RenameForm
              title={data.suggestion.title}
              onRename={(t) => act(() => curation.update(id, { title: t }), "Renamed.")}
              onDone={() => setRenaming(false)}
            />
          )}
          <PageHeader
            title={renaming ? <span className="sr-only">{data.suggestion.title}</span> : data.suggestion.title}
            aside={
              !renaming && (
                <Button variant="ghost" className="min-h-0 px-2 py-0.5 text-sm" onClick={() => setRenaming(true)}>
                  Rename
                </Button>
              )
            }
          >
            <p className="m-0">
              Asked for by <strong className="text-ink">{plural(data.suggestion.people, "person", "people")}</strong> at{" "}
              <strong className="text-ink">{plural(data.suggestion.orgs, "org", "orgs")}</strong>, in{" "}
              {plural(data.suggestion.mentions, "request", "requests")}
              {data.suggestion.votes > 0 && <>, plus {plural(data.suggestion.votes, "+1", "+1s")} from sales and the PM</>}.
            </p>
          </PageHeader>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-md text-muted">Status</span>
              <StatusPicker id={id} title={data.suggestion.title} status={data.suggestion.status} onChanged={refresh} />
              <Button onClick={() => setMerging(true)} disabled={rows.length === 0}>
                Merge into…
              </Button>
              <Button onClick={() => vote.open({ id, title: data.suggestion.title })}>+1 for a customer</Button>
            </div>
            <Listbox inline label="Sort requests" value={sort} options={SORT_OPTIONS} onChange={setSort} />
          </div>

          {data.votes.length > 0 && (
            <VotesSection votes={data.votes} onRemove={(v) => void act(() => votesApi.remove(v.id), `+1 for ${voterLabel(v)} removed.`)} />
          )}

          {rows.length > 0 && (
            <div
              className={cx(
                "flex min-h-12 flex-wrap items-center justify-between gap-3 rounded-sm border px-4 py-1.5 text-md",
                picked.length > 0 ? "border-accent bg-accent-soft" : "border-rule",
              )}
            >
              {picked.length > 0 ? (
                <>
                  <span>{plural(picked.length, "request", "requests")} selected</span>
                  <span className="flex gap-2">
                    <Button variant="ghost" onClick={() => setSelected(new Set())}>
                      Clear
                    </Button>
                    <Button variant="primary" onClick={() => setMoving(picked)}>
                      Move selected…
                    </Button>
                  </span>
                </>
              ) : (
                <span className="text-muted">Tick requests to move several at once.</span>
              )}
            </div>
          )}

          {rows.length === 0 ? (
            <Empty title="No requests in this suggestion" />
          ) : (
            <Panel as="ol">
              {rows.map((r) => (
                <PanelRow key={r.id} className="flex gap-4">
                  <input
                    type="checkbox"
                    aria-label={`Select "${r.title}"`}
                    checked={selected.has(r.id)}
                    onChange={() => toggle(r.id)}
                    className="mt-1 size-4 shrink-0 cursor-pointer accent-accent"
                  />
                  <div className="grid min-w-0 flex-1 gap-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                      <span className="font-semibold">{r.title}</span>
                      <span className="flex items-baseline gap-3">
                        <span className="whitespace-nowrap text-sm text-muted">{formatDate(r.receivedAt)}</span>
                        <Button variant="ghost" className="min-h-0 px-2 py-0.5 text-sm" onClick={() => setMoving([r.id])}>
                          Move…
                        </Button>
                      </span>
                    </div>
                    <CustomerWords quote>{r.quote}</CustomerWords>
                    <SenderLine name={r.senderName} org={r.org} channel={r.channel} />
                    <details className="text-md text-muted">
                      <summary className="cursor-pointer text-ink">Why it&apos;s here</summary>
                      <p className="m-0 mt-1.5 max-w-prose">{r.assignedBy === "pm" ? "Placed by the PM." : r.matchReason}</p>
                    </details>
                  </div>
                </PanelRow>
              ))}
            </Panel>
          )}

          {vote.drawer}
          <MoveDrawer key={`move:${moving?.join(",") ?? "closed"}`} requestIds={moving} currentId={id} onClose={() => setMoving(null)} onDone={moved} />
          <MergeDrawer
            key={`merge:${merging ? "open" : "closed"}`}
            open={merging}
            source={{ id, title: data.suggestion.title, requestCount: data.requests.length }}
            onClose={() => setMerging(false)}
            onDone={(into) => {
              setMerging(false);
              toast(`Merged "${data.suggestion.title}" into "${into.title}".`);
              router.push(`/pm/suggestions/${into.id}`);
            }}
          />
        </>
      )}
    </>
  );
}
