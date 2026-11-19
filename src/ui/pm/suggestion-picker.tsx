"use client";

import { useId, useState, type ReactNode } from "react";
import { cx } from "@/ui/components/cx";
import { Input } from "@/ui/components/field";
import type { Picked } from "./curation-api";

function Option({ name, checked, onSelect, children }: { name: string; checked: boolean; onSelect: () => void; children: ReactNode }) {
  return (
    <label
      className={cx(
        "flex cursor-pointer items-center gap-3 rounded-sm border px-3 py-2.5 text-md",
        checked ? "border-accent bg-accent-soft" : "border-rule hover:bg-neutral-soft",
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="cursor-pointer accent-accent" />
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="m-0 grid gap-1.5 border-0 p-0">
      <legend className="mb-1.5 p-0 text-sm font-semibold text-muted uppercase">{title}</legend>
      {children}
    </fieldset>
  );
}

/**
 * Picks a suggestion: "Suggested" first (when given), then a title search over every suggestion.
 * With `allowNew`, a last option takes a title for a new suggestion. `exclude` hides suggestions.
 */
export function SuggestionPicker({
  suggested,
  all,
  exclude,
  value,
  onChange,
  allowNew,
  newTitle,
  onNewTitle,
}: {
  suggested?: Picked[];
  all: Picked[];
  exclude: string[];
  value: string | "new" | null;
  onChange: (v: string | "new") => void;
  allowNew?: boolean;
  newTitle?: string;
  onNewTitle?: (t: string) => void;
}) {
  const name = useId();
  const [query, setQuery] = useState("");
  const hidden = new Set(exclude);
  const suggestedIds = new Set((suggested ?? []).map((s) => s.id));
  const q = query.trim().toLowerCase();
  const matches = (s: Picked) => !hidden.has(s.id) && s.title.toLowerCase().includes(q);
  // While searching, one list of matches (suggested first). Otherwise Suggested, then the rest.
  const groups: { title: string; items: Picked[] }[] = q
    ? [{ title: "Matching suggestions", items: [...(suggested ?? []), ...all.filter((s) => !suggestedIds.has(s.id))].filter(matches) }]
    : [
        ...((suggested ?? []).filter(matches).length ? [{ title: "Suggested", items: (suggested ?? []).filter(matches) }] : []),
        { title: "All suggestions", items: all.filter((s) => !suggestedIds.has(s.id) && matches(s)) },
      ];

  return (
    <div className="grid gap-5">
      <Input type="search" placeholder="Search suggestions by title" aria-label="Search suggestions" value={query} onChange={(e) => setQuery(e.target.value)} />
      {groups.map((g) => (
        <Group key={g.title} title={g.title}>
          {g.items.length === 0 && <p className="m-0 text-md text-muted">No {q ? "matching" : "other"} suggestions.</p>}
          {g.items.map((s) => (
            <Option key={s.id} name={name} checked={value === s.id} onSelect={() => onChange(s.id)}>
              {s.title}
            </Option>
          ))}
        </Group>
      ))}
      {allowNew && (
        <Group title="Or start a new one">
          <Option name={name} checked={value === "new"} onSelect={() => onChange("new")}>
            New suggestion…
          </Option>
          {value === "new" && (
            <Input
              autoFocus
              aria-label="New suggestion title"
              placeholder="Title, for example: Export reports to CSV"
              maxLength={200}
              value={newTitle}
              onChange={(e) => onNewTitle?.(e.target.value)}
            />
          )}
        </Group>
      )}
    </div>
  );
}
