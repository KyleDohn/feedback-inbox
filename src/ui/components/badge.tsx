import type { ReactNode } from "react";
import { cx } from "./cx";

export type BadgeTone = "neutral" | "info" | "success" | "attention";

const PILL: Record<BadgeTone, string> = {
  neutral: "bg-neutral-soft text-muted",
  info: "bg-accent-soft text-accent",
  success: "bg-success-soft text-success",
  attention: "bg-attention-soft text-attention",
};

/** A rounded label. `dot` adds a status dot in the label's colour. */
export function Badge({ tone = "neutral", dot, children }: { tone?: BadgeTone; dot?: boolean; children: ReactNode }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-sm font-semibold", PILL[tone])}>
      {dot && <span aria-hidden className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

const TAG: Record<"neutral" | "success", string> = {
  neutral: "border-rule-strong text-muted",
  success: "border-success-rule text-success",
};

/** A square, outlined label for a record's state, such as a suggestion's status. */
export function Tag({ tone = "neutral", children }: { tone?: "neutral" | "success"; children: ReactNode }) {
  return <span className={cx("inline-block rounded-sm border px-2 py-px text-sm", TAG[tone])}>{children}</span>;
}
