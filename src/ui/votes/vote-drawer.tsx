"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { Button } from "@/ui/components/button";
import { cx } from "@/ui/components/cx";
import { Drawer } from "@/ui/components/drawer";
import { Field, Input, Textarea } from "@/ui/components/field";
import { Loading } from "@/ui/components/states";
import { useToast } from "@/ui/components/toast";
import { VoteInvalid, votesApi, type Org, type Voter } from "./votes-api";

type Target = { id: string; title: string };
type Mode = "org" | "person";

const via = (role: Voter["castByRole"]) => (role === "pm" ? "via PM" : "via sales");

function Choice({ name, checked, onSelect, children }: { name: string; checked: boolean; onSelect: () => void; children: ReactNode }) {
  return (
    <label
      className={cx(
        "flex cursor-pointer items-center gap-3 rounded-sm border px-3 py-2.5 text-md",
        checked ? "border-accent bg-accent-soft" : "border-rule hover:bg-neutral-soft",
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="cursor-pointer accent-accent" />
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}

/** Organizations matching the search, 250ms after the last keystroke. */
function useOrgSearch(q: string) {
  const [state, setState] = useState<{ q: string; orgs: Org[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      votesApi
        .orgs(q)
        .then((orgs) => alive && (setState({ q, orgs }), setError(null)))
        .catch((e: Error) => alive && setError(e.message));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [q]);
  return { orgs: state?.orgs, error };
}

export type VoteDone = { voteId: string; label: string; created: boolean };

/**
 * Adds a customer's +1 to a suggestion: an organization from a search, or one person by exact email.
 * Nobody else's contacts are ever listed (PRD Users). Callers remount it (with `key`) for each open.
 */
export function VoteDrawer({ target, onClose, onDone }: { target: Target | null; onClose: () => void; onDone: (done: VoteDone) => void }) {
  const name = useId();
  const [mode, setMode] = useState<Mode>("org");
  const [query, setQuery] = useState("");
  const [orgId, setOrgId] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [personName, setPersonName] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [voters, setVoters] = useState<Voter[] | null>(null);
  const { orgs, error: searchError } = useOrgSearch(query.trim());

  useEffect(() => {
    if (!target) return;
    let alive = true;
    votesApi
      .voters(target.id)
      .then((v) => alive && setVoters(v))
      .catch(() => alive && setVoters([]));
    return () => {
      alive = false;
    };
  }, [target]);

  const picked = orgs?.find((o) => o.id === orgId);
  const ready = mode === "org" ? !!orgId : email.trim().length > 0;

  async function submit() {
    if (!target || !ready) return;
    setBusy(true);
    setFailed(null);
    setFields({});
    try {
      const customer = mode === "org" ? { orgId: orgId! } : { email: email.trim(), ...(personName.trim() && { name: personName.trim() }) };
      const { vote, created } = await votesApi.cast(target.id, customer, note.trim() || undefined);
      const label = mode === "org" ? (picked?.name ?? "the organization") : personName.trim() || email.trim();
      onDone({ voteId: vote.id, label, created });
    } catch (e) {
      if (e instanceof VoteInvalid) setFields(e.fields);
      setFailed((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer
      open={target !== null}
      onClose={onClose}
      title="+1 for a customer"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!ready || busy} onClick={submit}>
            {busy ? "Adding…" : "Add +1"}
          </Button>
        </>
      }
    >
      <form
        className="grid gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p className="m-0 text-md text-muted">
          For a customer who asked for <strong className="text-ink">{target?.title}</strong> on a call, in a meeting or some other way.
        </p>

        <div className="grid gap-1.5">
          <span className="text-sm font-semibold text-muted uppercase">Already +1&apos;d</span>
          {voters === null ? (
            <Loading label="Loading +1s" />
          ) : voters.length === 0 ? (
            <p className="m-0 text-md text-muted">No +1s yet.</p>
          ) : (
            <ul className="m-0 grid list-none gap-1 p-0 text-md">
              {voters.map((v) => (
                <li key={v.id}>
                  {v.label} <span className="text-muted">({via(v.castByRole)})</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <fieldset className="m-0 grid gap-1.5 border-0 p-0">
          <legend className="mb-1.5 p-0 text-sm font-semibold text-muted uppercase">Who is it for?</legend>
          <Choice name={`${name}-mode`} checked={mode === "org"} onSelect={() => setMode("org")}>
            An organization
          </Choice>
          <Choice name={`${name}-mode`} checked={mode === "person"} onSelect={() => setMode("person")}>
            A specific person, by email
          </Choice>
        </fieldset>

        {mode === "org" ? (
          <div className="grid gap-2">
            <Input type="search" aria-label="Search organizations" placeholder="Search organizations by name or domain" maxLength={200} value={query} onChange={(e) => setQuery(e.target.value)} />
            {searchError && <p className="m-0 text-md text-danger">{searchError}</p>}
            {!orgs && !searchError && <Loading label="Loading organizations" />}
            {orgs && orgs.length === 0 && (
              <p className="m-0 text-md text-muted">No organization matches. To +1 someone new, choose &ldquo;A specific person, by email&rdquo;.</p>
            )}
            {orgs && orgs.length > 0 && (
              <fieldset className="m-0 grid gap-1.5 border-0 p-0">
                <legend className="sr-only">Organizations</legend>
                {orgs.map((o) => (
                  <Choice key={o.id} name={`${name}-org`} checked={orgId === o.id} onSelect={() => setOrgId(o.id)}>
                    {o.name} <span className="text-muted">· {o.domain}</span>
                  </Choice>
                ))}
              </fieldset>
            )}
            {fields.orgId && <p role="alert" className="m-0 text-sm text-danger">{fields.orgId}</p>}
          </div>
        ) : (
          <div className="grid gap-3">
            <Field label="Email" error={fields.email}>
              <Input type="email" autoComplete="off" maxLength={320} value={email} aria-invalid={!!fields.email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field label="Name" hint="Optional" error={fields.name}>
              <Input autoComplete="off" maxLength={200} value={personName} aria-invalid={!!fields.name} onChange={(e) => setPersonName(e.target.value)} />
            </Field>
          </div>
        )}

        <Field label="Note" hint="Optional. Only the product team sees it." error={fields.note}>
          <Textarea rows={3} maxLength={500} value={note} aria-invalid={!!fields.note} onChange={(e) => setNote(e.target.value)} />
        </Field>

        {failed && !Object.keys(fields).length && (
          <p role="alert" className="m-0 text-md text-danger">
            {failed}
          </p>
        )}
      </form>
    </Drawer>
  );
}

/**
 * The +1 flow for a page: `open(suggestion)` shows the drawer, and a success toast offers Undo.
 * `onChanged` runs after a vote is added or undone, so the page's counts update at once.
 */
export function useVoteAction(onChanged: () => void) {
  const toast = useToast();
  const [target, setTarget] = useState<Target | null>(null);
  const [opened, setOpened] = useState(0);

  const undo = (voteId: string, label: string) =>
    votesApi
      .remove(voteId)
      .then(() => {
        toast(`+1 for ${label} removed`);
        onChanged();
      })
      .catch((e: Error) => toast(e.message, "error"));

  const drawer = (
    <VoteDrawer
      key={opened}
      target={target}
      onClose={() => setTarget(null)}
      onDone={({ voteId, label, created }) => {
        setTarget(null);
        if (created) toast(`+1 for ${label} added`, "success", { label: "Undo", onClick: () => void undo(voteId, label) });
        else toast(`${label} had already +1'd this, so nothing changed`);
        onChanged();
      }}
    />
  );

  return {
    open: (t: Target) => {
      setOpened((n) => n + 1);
      setTarget(t);
    },
    drawer,
  };
}
