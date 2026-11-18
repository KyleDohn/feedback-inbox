import { Tag } from "@/ui/components/badge";

const LABELS: Record<string, string> = { open: "Open", roadmap: "Roadmap", passed: "Passed" };

/** A suggestion's PM status: open, roadmap or passed. Roadmap is the one marked in colour. */
export function SuggestionStatus({ status }: { status: string }) {
  return <Tag tone={status === "roadmap" ? "success" : "neutral"}>{LABELS[status] ?? status}</Tag>;
}
