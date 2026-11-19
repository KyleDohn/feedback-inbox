import type { ReactNode, TdHTMLAttributes, ThHTMLAttributes } from "react";
import { cx } from "./cx";

/**
 * A data table on a Panel surface. Scrolls sideways inside its box on narrow screens. From `md` up it
 * doesn't clip, so a dropdown in a cell (the list's status picker) can open past the last row.
 */
export function Table({ children, minWidth = "md" }: { children: ReactNode; minWidth?: "md" | "lg" }) {
  return (
    <div className="overflow-x-auto rounded-sm md:overflow-visible border border-rule bg-surface">
      <table className={cx("w-full border-collapse", minWidth === "md" ? "min-w-160" : "min-w-200")}>{children}</table>
    </div>
  );
}

export function Th({ className, align = "left", ...rest }: ThHTMLAttributes<HTMLTableCellElement> & { align?: "left" | "right" }) {
  return <th className={cx("px-3 py-2.5 text-sm font-normal text-muted", align === "right" ? "text-right" : "text-left", className)} {...rest} />;
}

export function Td({ className, align = "left", ...rest }: TdHTMLAttributes<HTMLTableCellElement> & { align?: "left" | "right" }) {
  return <td className={cx("border-t border-rule px-3 py-3 align-top", align === "right" && "text-right", className)} {...rest} />;
}

/** A column header that sorts by its column. The active one is underlined and marked for screen readers. */
export function SortHeader({ label, active, onSort, align = "left", className }: { label: string; active: boolean; onSort: () => void; align?: "left" | "right"; className?: string }) {
  return (
    <Th align={align} aria-sort={active ? "descending" : "none"} className={className}>
      <button
        type="button"
        onClick={onSort}
        className={cx("cursor-pointer border-0 bg-transparent p-0 text-sm", active ? "font-semibold text-ink underline underline-offset-4" : "text-muted hover:text-ink")}
      >
        {label}
        {active && <span aria-hidden> ↓</span>}
      </button>
    </Th>
  );
}
