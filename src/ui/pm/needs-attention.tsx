"use client";

import { useState } from "react";
import { Button } from "@/ui/components/button";
import { CustomerWords } from "@/ui/components/customer-words";
import { formatDateTime, plural } from "@/ui/components/format";
import { ErrorState } from "@/ui/components/states";
import { useToast } from "@/ui/components/toast";
import { jsonOrThrow, usePoll } from "@/ui/hooks/use-poll";
import { apiFetch } from "@/ui/identity/identity";

type FailedMessage = {
  id: string;
  source: "email" | "form";
  preview: string;
  errorCode: string;
  explanation: string;
  attempts: number;
  receivedAt: string;
  sender: { name: string; email: string };
  org: { name: string; domain: string } | null;
};

function WarningIcon() {
  return (
    <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d="M8 1.8 15 14H1zM8 6.5v3.5M8 11.8v.4" />
    </svg>
  );
}

/**
 * Failed messages with a plain-language reason and a Retry button. Hidden while nothing has
 * failed. A retried message leaves the strip at the next poll.
 */
export function NeedsAttention({ role }: { role: string }) {
  const { data, error, forbidden } = usePoll(
    `failed:${role}`,
    () => apiFetch("/api/messages/failed").then((r) => jsonOrThrow<{ messages: FailedMessage[] }>(r)),
  );
  // Rows whose Retry is in flight or done, until the poll drops them.
  const [retrying, setRetrying] = useState<Set<string>>(new Set());
  const toast = useToast();

  async function retry(id: string) {
    setRetrying((s) => new Set(s).add(id));
    try {
      const res = await apiFetch(`/api/messages/${id}/retry`, { method: "POST" });
      if (!res.ok) throw new Error(`Retry failed (${res.status})`);
    } catch (err) {
      setRetrying((s) => {
        const next = new Set(s);
        next.delete(id);
        return next;
      });
      toast(`${(err as Error).message}. Try again in a moment.`, "error");
    }
  }

  // The page shows the role error once. This strip stays out of the way.
  if (forbidden) return null;
  if (error && !data) return <ErrorState>Couldn&apos;t load messages that need attention: {error}</ErrorState>;
  if (!data || data.messages.length === 0) return null;

  const count = data.messages.length;
  return (
    <section aria-labelledby="needs-attention" className="flex flex-col gap-3 rounded-sm border border-attention-rule bg-attention-soft px-4 py-3.5">
      <h2 id="needs-attention" className="m-0 flex items-center gap-2 text-base text-attention">
        <WarningIcon />
        {count === 1 ? "1 message needs attention" : `${count} messages need attention`}
      </h2>
      {error && <p className="m-0 text-md text-attention">Couldn&apos;t refresh this list ({error}). It may be out of date.</p>}
      <ul className="m-0 flex list-none flex-col p-0">
        {data.messages.map((m) => (
          <li key={m.id} className="flex flex-wrap items-start justify-between gap-4 border-t border-attention-rule py-3 last:pb-0">
            <div className="flex min-w-0 flex-[1_1_26rem] flex-col gap-1">
              <span className="font-semibold">{m.explanation}</span>
              <CustomerWords clamp>{m.preview}</CustomerWords>
              <span className="text-sm text-muted">
                {m.sender.name}
                {m.org ? ` (${m.org.name})` : ""}, {m.source}, {formatDateTime(m.receivedAt)}. {plural(m.attempts, "attempt", "attempts")}, code{" "}
                <code className="font-mono">{m.errorCode}</code>.
              </span>
            </div>
            <Button onClick={() => retry(m.id)} disabled={retrying.has(m.id)}>
              {retrying.has(m.id) ? "Retrying…" : "Retry"}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
