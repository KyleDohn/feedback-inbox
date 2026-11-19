"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./button";

/**
 * A small centred dialog that asks the PM to confirm an action that can't be undone. Built on a native
 * modal `<dialog>`, so it stacks above an open Drawer. Escape or Cancel backs out without acting.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  busyLabel,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  busyLabel: string;
  busy: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={(e) => {
        if (e.target === e.currentTarget && open) onCancel();
      }}
      className="m-auto w-full max-w-md rounded-sm border border-rule bg-surface p-0 text-ink shadow-toast backdrop:bg-scrim"
    >
      <div className="grid gap-4 px-5 py-5">
        <h2 id={titleId} className="m-0 text-lg">
          {title}
        </h2>
        <div className="text-base">{children}</div>
        {error && (
          <p role="alert" className="m-0 text-md text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={onConfirm} disabled={busy} autoFocus>
            {busy ? busyLabel : confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
