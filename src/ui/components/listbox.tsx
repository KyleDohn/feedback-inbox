"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "./cx";

export type ListboxOption<T extends string> = { value: T; label: string; hint?: string; icon?: ReactNode };

function Chevron() {
  return (
    <svg aria-hidden width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" className="shrink-0 text-muted">
      <path d="M3 4.5 6 7.5 9 4.5" />
    </svg>
  );
}

function Check() {
  return (
    <svg aria-hidden width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" className="shrink-0">
      <path d="M3 8.5 6.5 12 13 4.5" />
    </svg>
  );
}

/**
 * A single-choice dropdown that replaces the native `<select>`. A button opens a listbox. Arrow keys,
 * Home and End move, Enter or Space picks, and Escape or a click outside closes it.
 *
 * With `icon`, the trigger is an icon-only button (give it `label`) and the menu aligns to the right.
 * `compact` makes a small trigger for a table cell, and `tone` replaces the trigger's border and text
 * colours (the status picker colours Roadmap green).
 */
export function Listbox<T extends string>({
  value,
  onChange,
  options,
  label,
  icon,
  inline,
  compact,
  tone,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: ListboxOption<T>[];
  /** The accessible name. Pair a visible label with `aria-labelledby` instead by wrapping in Field. */
  label: string;
  icon?: ReactNode;
  /** Size the button to its content instead of filling the row. */
  inline?: boolean;
  compact?: boolean;
  tone?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const selected = Math.max(0, options.findIndex((o) => o.value === value));
  const current = options[selected];

  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    if (open) list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function show() {
    setActive(selected);
    setOpen(true);
  }

  function close(refocus = true) {
    setOpen(false);
    if (refocus) button.current?.focus();
  }

  function pick(i: number) {
    onChange(options[i].value);
    close();
  }

  function onButtonKey(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      show();
    }
  }

  function onListKey(e: KeyboardEvent) {
    const last = options.length - 1;
    const moves: Record<string, () => number> = {
      ArrowDown: () => Math.min(last, active + 1),
      ArrowUp: () => Math.max(0, active - 1),
      Home: () => 0,
      End: () => last,
    };
    if (moves[e.key]) {
      e.preventDefault();
      setActive(moves[e.key]());
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(active);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      close(false);
    }
  }

  return (
    <div ref={root} className={cx("relative", icon || inline || compact ? "inline-block" : "block", className)}>
      <button
        ref={button}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-label={icon ? `${label}: ${current?.label}` : undefined}
        onClick={() => (open ? close() : show())}
        onKeyDown={onButtonKey}
        className={cx(
          "cursor-pointer rounded-sm border bg-surface hover:bg-neutral-soft active:translate-y-px",
          tone ?? "border-rule-strong text-ink",
          icon
            ? "flex size-9 items-center justify-center text-muted hover:text-ink"
            : cx(
                "inline-flex items-center justify-between text-left",
                compact ? "min-h-7 gap-1.5 px-2 py-0.5 text-sm" : "min-h-9 gap-2 px-2.5 py-1.5",
                !inline && !compact && "w-full",
              ),
        )}
      >
        {icon ?? (
          <>
            <span className="truncate">
              <span className="sr-only">{label}: </span>
              {current?.label}
            </span>
            <Chevron />
          </>
        )}
      </button>
      {open && (
        <ul
          ref={list}
          id={`${id}-list`}
          role="listbox"
          tabIndex={-1}
          aria-label={label}
          aria-activedescendant={`${id}-${active}`}
          onKeyDown={onListKey}
          className={cx(
            "absolute z-40 m-0 mt-1 max-h-96 min-w-full list-none overflow-y-auto rounded-sm border border-rule bg-surface p-1 shadow-toast outline-none",
            icon ? "right-0 w-40" : "left-0 w-max",
          )}
        >
          {options.map((o, i) => (
            <li
              key={o.value}
              id={`${id}-${i}`}
              data-index={i}
              role="option"
              aria-label={o.hint ? `${o.label}, ${o.hint}` : o.label}
              aria-selected={o.value === value}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(i)}
              className={cx("flex cursor-pointer items-center gap-2 rounded-sm px-2.5 py-1.5", i === active && "bg-neutral-soft")}
            >
              {o.icon && <span className="text-muted">{o.icon}</span>}
              <span className="min-w-0 flex-1">
                <span className="block truncate">{o.label}</span>
                {o.hint && <span className="block truncate text-sm text-muted">{o.hint}</span>}
              </span>
              <span className={cx("text-accent", o.value !== value && "invisible")}>
                <Check />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
