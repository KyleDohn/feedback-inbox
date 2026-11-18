import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx";

type Variant = "primary" | "secondary" | "ghost";

const VARIANTS: Record<Variant, string> = {
  primary: "border-ink bg-ink text-paper hover:opacity-90",
  secondary: "border-rule-strong bg-surface text-ink hover:bg-neutral-soft",
  ghost: "border-transparent bg-transparent text-ink hover:bg-neutral-soft",
};

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant };

export function Button({ variant = "secondary", className, type = "button", ...rest }: Props) {
  return (
    <button
      type={type}
      className={cx(
        "inline-flex min-h-9 items-center justify-center gap-2 rounded-sm border px-3.5 py-1.5 text-md font-semibold",
        "disabled:cursor-not-allowed disabled:border-rule disabled:bg-transparent disabled:text-muted disabled:opacity-100",
        VARIANTS[variant],
        className,
      )}
      {...rest}
    />
  );
}
