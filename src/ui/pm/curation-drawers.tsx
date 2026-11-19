"use client";

import { useEffect, useState } from "react";
import { Button } from "@/ui/components/button";
import { ConfirmDialog } from "@/ui/components/confirm-dialog";
import { Drawer } from "@/ui/components/drawer";
import { plural } from "@/ui/components/format";
import { Loading } from "@/ui/components/states";
import { curation, type Picked } from "./curation-api";
import { SuggestionPicker } from "./suggestion-picker";

/**
 * Loads the picker's lists when the drawer opens. Callers remount a drawer (with `key`) each time it
 * opens, so its state starts fresh without resetting it in an effect.
 */
function usePickerLists(open: boolean, requestIds: string[] | null) {
  const [lists, setLists] = useState<{ suggested?: Picked[]; all: Picked[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = requestIds?.join(",") ?? "";
  useEffect(() => {
    if (!open) return;
    let alive = true;
    Promise.all([requestIds ? curation.nearest(requestIds) : Promise.resolve(null), curation.all()])
      .then(([nearest, all]) => alive && setLists({ suggested: nearest?.suggestions, all: all.suggestions }))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
    // `key` stands for requestIds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, key]);
  return { lists, error };
}

export type MoveDone = { targetTitle: string; moved: number; deleted: string[] };

/** Moves the selected requests to another suggestion, or into a new one. */
export function MoveDrawer({
  requestIds,
  currentId,
  onClose,
  onDone,
}: {
  requestIds: string[] | null;
  currentId: string;
  onClose: () => void;
  onDone: (done: MoveDone) => void;
}) {
  const open = requestIds !== null;
  const { lists, error } = usePickerLists(open, requestIds);
  const [value, setValue] = useState<string | "new" | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const title = newTitle.trim();
  const ready = value === "new" ? title.length > 0 : value !== null;

  async function submit() {
    if (!requestIds || !ready) return;
    setBusy(true);
    setFailed(null);
    try {
      if (value === "new") {
        const res = await curation.createWith(title, requestIds);
        onDone({ targetTitle: title, moved: res.moved ?? 0, deleted: res.deleted ?? [] });
      } else {
        const res = await curation.move(requestIds, value!);
        const target = lists?.all.find((s) => s.id === value) ?? lists?.suggested?.find((s) => s.id === value);
        onDone({ targetTitle: target?.title ?? "the suggestion", moved: res.moved, deleted: res.deleted });
      }
    } catch (e) {
      setFailed((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const count = requestIds?.length ?? 0;
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={`Move ${plural(count, "request", "requests")}`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!ready || busy} onClick={submit}>
            {busy ? "Moving…" : value === "new" ? "Create and move" : "Move"}
          </Button>
        </>
      }
    >
      {error && <p className="m-0 text-md text-danger">{error}</p>}
      {failed && <p role="alert" className="m-0 mb-4 text-md text-danger">{failed}</p>}
      {!lists && !error && <Loading label="Loading suggestions" />}
      {lists && (
        <SuggestionPicker
          suggested={lists.suggested}
          all={lists.all}
          exclude={[currentId]}
          value={value}
          onChange={setValue}
          allowNew
          newTitle={newTitle}
          onNewTitle={setNewTitle}
        />
      )}
    </Drawer>
  );
}

/** Merges this suggestion into another. The PM picks the target in the drawer, then confirms in a dialog. */
export function MergeDrawer({
  open,
  source,
  onClose,
  onDone,
}: {
  open: boolean;
  source: { id: string; title: string; requestCount: number };
  onClose: () => void;
  onDone: (into: Picked) => void;
}) {
  const { lists, error } = usePickerLists(open, null);
  const [value, setValue] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const target = lists?.all.find((s) => s.id === value);

  async function submit() {
    if (!target) return;
    setBusy(true);
    setFailed(null);
    try {
      await curation.merge(source.id, target.id);
      onDone(target);
    } catch (e) {
      setFailed((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Drawer
        open={open}
        onClose={onClose}
        title="Merge into another suggestion"
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" disabled={!target} onClick={() => setConfirming(true)}>
              Merge…
            </Button>
          </>
        }
      >
        {error && <p className="m-0 text-md text-danger">{error}</p>}
        {!lists && !error && <Loading label="Loading suggestions" />}
        {lists && <SuggestionPicker all={lists.all} exclude={[source.id]} value={value} onChange={setValue} />}
      </Drawer>
      {/* A sibling of the drawer, not a child, so its close event never reaches the drawer. */}
      <ConfirmDialog
        open={open && confirming && !!target}
        title="Merge these suggestions?"
        confirmLabel="Merge"
        busyLabel="Merging…"
        busy={busy}
        error={failed}
        onConfirm={submit}
        onCancel={() => {
          setConfirming(false);
          setFailed(null);
        }}
      >
        {target && (
          <p className="m-0">
            Move {plural(source.requestCount, "request", "requests")} into <strong>{target.title}</strong> and delete{" "}
            <strong>{source.title}</strong>. This can&apos;t be undone.
          </p>
        )}
      </ConfirmDialog>
    </>
  );
}
