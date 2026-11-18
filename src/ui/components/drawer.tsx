"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * A side panel over the page, built on a native modal `<dialog>`: focus is trapped, Escape closes it
 * and the page behind is inert. Issue 08's move and merge actions are its first users.
 */
export function Drawer({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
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
      onClose={onClose}
      onClick={(e) => {
        // A click on the backdrop lands on the dialog itself.
        if (e.target === ref.current) onClose();
      }}
      className="fixed inset-y-0 right-0 left-auto m-0 h-full max-h-none w-full max-w-md border-0 border-l border-rule bg-surface p-0 text-ink backdrop:bg-scrim"
    >
      <div className="flex h-full flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-rule px-5 py-4">
          <h2 id={titleId} className="m-0 text-lg">
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="cursor-pointer rounded-sm border-0 bg-transparent px-2 py-1 text-lg text-muted hover:text-ink">
            ×
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-rule px-5 py-3">{footer}</footer>}
      </div>
    </dialog>
  );
}
