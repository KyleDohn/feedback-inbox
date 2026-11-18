import type { ReactNode } from "react";

/** A quiet placeholder while the first load is in flight. */
export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <p role="status" className="flex animate-appear-late items-center gap-2 py-6 text-md text-muted">
      <span aria-hidden className="size-2 animate-pulse rounded-full bg-muted" />
      {label}…
    </p>
  );
}

/** Nothing to show yet. Says what will appear here, and optionally what to do. */
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-sm border border-dashed border-rule-strong px-5 py-8 text-center">
      <p className="m-0 font-semibold">{title}</p>
      {children && <p className="m-0 mt-1 text-md text-muted">{children}</p>}
    </div>
  );
}

/** A load or action failed. Says what happened and what to do about it. */
export function ErrorState({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="m-0 rounded-sm border border-attention-rule bg-attention-soft px-4 py-3 text-md text-attention">
      {children}
    </p>
  );
}
