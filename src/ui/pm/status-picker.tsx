"use client";

import { Listbox } from "@/ui/components/listbox";
import { useToast } from "@/ui/components/toast";
import { curation } from "./curation-api";

export type Status = "open" | "roadmap" | "passed";

const OPTIONS: { value: Status; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "roadmap", label: "Roadmap" },
  { value: "passed", label: "Passed" },
];

/**
 * The PM's control for a suggestion's status, used on the list and the detail page. It reads as a
 * dropdown (border and chevron) so it's clearly clickable, and Roadmap shows in green like the tag.
 * Joining the roadmap appends to its end. `onChanged` runs after the change, to refresh the view.
 */
export function StatusPicker({
  id,
  title,
  status,
  compact,
  onChanged,
}: {
  id: string;
  title: string;
  status: Status;
  compact?: boolean;
  onChanged: () => void;
}) {
  const toast = useToast();

  async function change(next: Status) {
    if (next === status) return;
    try {
      await curation.update(id, { status: next });
      toast(next === "roadmap" ? `Added "${title}" to the end of the roadmap.` : `Marked "${title}" ${next}.`);
    } catch (e) {
      toast((e as Error).message, "error");
    }
    onChanged();
  }

  return (
    <Listbox
      inline
      compact={compact}
      label={`Status of "${title}"`}
      value={status}
      options={OPTIONS}
      tone={status === "roadmap" ? "border-success-rule text-success" : undefined}
      onChange={(next) => void change(next)}
    />
  );
}
