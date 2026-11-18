import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cx } from "./cx";

const CONTROL =
  "w-full rounded-sm border border-rule-strong bg-surface px-2.5 py-2 text-base text-ink placeholder:text-muted aria-invalid:border-danger";

/** A labelled control with an optional hint and an error message. */
export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-md font-semibold">
      <span>
        {label}
        {hint && <span className="ml-1.5 font-normal text-muted">{hint}</span>}
      </span>
      {children}
      {error && (
        <span role="alert" className="text-sm font-normal text-danger">
          {error}
        </span>
      )}
    </label>
  );
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx(CONTROL, "min-h-10 font-normal read-only:bg-neutral-soft read-only:text-muted", className)} {...rest} />;
}

/** `customer` sets what's typed in the serif, since it's the customer's own words. */
export function Textarea({ className, customer, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { customer?: boolean }) {
  return <textarea className={cx(CONTROL, "resize-y font-normal", customer && "font-serif text-quote", className)} {...rest} />;
}

export function Select({ className, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cx(CONTROL, "min-h-9 w-auto py-1.5 font-normal", className)} {...rest} />;
}
