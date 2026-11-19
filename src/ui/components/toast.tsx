"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "./cx";

export type ToastTone = "success" | "error";
export type ToastAction = { label: string; onClick: () => void };
type Toast = { id: number; message: string; tone: ToastTone; action?: ToastAction };

const ToastContext = createContext<(message: string, tone?: ToastTone, action?: ToastAction) => void>(() => {});

/** Shows a short-lived message. `tone: "error"` stays until dismissed. An `action` (such as Undo) adds a button that runs it and dismisses the toast. */
export function useToast() {
  return useContext(ToastContext);
}

const DISMISS_MS = 5000;
// Long enough to read the message and reach the Undo.
const ACTION_DISMISS_MS = 10_000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(0);

  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);
  const show = useCallback((message: string, tone: ToastTone = "success", action?: ToastAction) => {
    const id = ++next.current;
    setToasts((ts) => [...ts, { id, message, tone, action }]);
  }, []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <ToastRegion toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}

/** The live region toasts appear in. Always rendered, so screen readers announce what's added. */
export function ToastRegion({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }) {
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-end gap-2 sm:left-auto">
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  useEffect(() => {
    if (toast.tone === "error") return;
    const timer = setTimeout(() => onDismiss(toast.id), toast.action ? ACTION_DISMISS_MS : DISMISS_MS);
    return () => clearTimeout(timer);
  }, [toast, onDismiss]);

  return (
    <div
      className={cx(
        "pointer-events-auto flex max-w-sm items-start gap-3 rounded-sm px-4 py-3 text-md shadow-toast",
        toast.tone === "error" ? "border border-attention-rule bg-attention-soft text-attention" : "bg-ink text-paper",
      )}
    >
      <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" className="mt-0.5 shrink-0">
        {toast.tone === "error" ? <path d="M8 1.8 15 14H1zM8 6.5v3.5M8 11.8v.4" /> : <path d="M3 8.5 6.5 12 13 4.5" />}
      </svg>
      <span className="flex-1">{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            toast.action!.onClick();
            onDismiss(toast.id);
          }}
          className="-my-1 cursor-pointer rounded-sm border-0 bg-transparent px-1.5 font-semibold text-current underline underline-offset-2 hover:opacity-80"
        >
          {toast.action.label}
        </button>
      )}
      <button type="button" onClick={() => onDismiss(toast.id)} aria-label="Dismiss" className="-my-1 -mr-1 cursor-pointer rounded-sm border-0 bg-transparent px-1.5 text-current opacity-70 hover:opacity-100">
        ×
      </button>
    </div>
  );
}
