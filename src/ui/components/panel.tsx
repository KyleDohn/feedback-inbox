import type { ReactNode } from "react";
import { cx } from "./cx";

/** The bordered surface that lists and forms sit on. */
export function Panel({ children, className, as: Tag = "div" }: { children: ReactNode; className?: string; as?: "div" | "ul" | "ol" | "form" | "section" }) {
  return <Tag className={cx("m-0 list-none rounded-sm border border-rule bg-surface p-0", className)}>{children}</Tag>;
}

/** A row inside a Panel list, divided from the one above by a hairline. */
export function PanelRow({ children, className }: { children: ReactNode; className?: string }) {
  return <li className={cx("border-t border-rule px-5 py-4 first:border-t-0", className)}>{children}</li>;
}
