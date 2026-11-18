import type { ReactNode } from "react";
import { cx } from "./cx";

/**
 * Text a customer wrote: quotes, previews, message bodies. It's set in the serif, so it never reads
 * as the app's or the model's words. Everything else stays in the sans.
 */
export function CustomerWords({
  children,
  quote,
  clamp,
  className,
}: {
  children: ReactNode;
  /** A pull quote: italic, larger, in quotation marks. */
  quote?: boolean;
  /** Cut to two lines. */
  clamp?: boolean;
  className?: string;
}) {
  if (quote) {
    return (
      <blockquote className={cx("m-0 max-w-prose font-serif text-quote italic", className)}>
        &ldquo;{children}&rdquo;
      </blockquote>
    );
  }
  return <span className={cx("font-serif", clamp && "line-clamp-2", className)}>{children}</span>;
}
