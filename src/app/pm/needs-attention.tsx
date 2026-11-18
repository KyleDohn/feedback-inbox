"use client";

import { useState } from "react";
import { apiFetch } from "@/ui/identity";
import { jsonOrThrow, usePoll } from "@/ui/use-poll";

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

/**
 * Failed messages with a plain-language reason and a Retry button. Hidden while nothing has
 * failed. A retried message leaves the strip at the next poll.
 */
export function NeedsAttention({ role }: { role: string }) {
  const { data, error } = usePoll(
    () => apiFetch("/api/messages/failed").then((r) => jsonOrThrow<{ messages: FailedMessage[] }>(r)),
    [role],
  );
  // Rows whose Retry is in flight or done, until the poll drops them. Rows whose Retry failed.
  const [retrying, setRetrying] = useState<Set<string>>(new Set());
  const [retryErrors, setRetryErrors] = useState<Record<string, string>>({});

  async function retry(id: string) {
    setRetrying((s) => new Set(s).add(id));
    setRetryErrors((e) => {
      const next = { ...e };
      delete next[id];
      return next;
    });
    try {
      const res = await apiFetch(`/api/messages/${id}/retry`, { method: "POST" });
      if (!res.ok) throw new Error(`Retry failed (${res.status})`);
    } catch (err) {
      setRetrying((s) => {
        const next = new Set(s);
        next.delete(id);
        return next;
      });
      setRetryErrors((e) => ({ ...e, [id]: (err as Error).message }));
    }
  }

  if (error && !data) {
    return <p role="alert">Couldn&apos;t load messages that need attention: {error}</p>;
  }
  if (!data || data.messages.length === 0) return null;

  return (
    <section aria-labelledby="needs-attention" style={{ border: "1px solid #d97706", background: "#fffbeb", padding: "8px 12px", marginBottom: 16 }}>
      <h2 id="needs-attention" style={{ fontSize: "1em", margin: "0 0 8px" }}>
        Needs attention ({data.messages.length})
      </h2>
      {error && (
        <p role="alert" style={{ margin: "0 0 8px", fontSize: "0.9em" }}>
          Couldn&apos;t refresh this list ({error}). It may be out of date.
        </p>
      )}
      <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
        {data.messages.map((m) => (
          <li key={m.id} style={{ display: "flex", gap: 12, alignItems: "baseline", justifyContent: "space-between" }}>
            <div>
              <div>
                <strong>{m.explanation}</strong>
              </div>
              <small style={{ color: "#555" }}>
                {new Date(m.receivedAt).toLocaleString()} · {m.sender.name}
                {m.org ? ` (${m.org.name})` : ""} · {m.source} · {m.attempts} {m.attempts === 1 ? "attempt" : "attempts"} ·{" "}
                <code>{m.errorCode}</code>
              </small>
              <div style={{ color: "#333" }}>{m.preview}</div>
              {retryErrors[m.id] && <small role="alert">{retryErrors[m.id]}</small>}
            </div>
            <button type="button" onClick={() => retry(m.id)} disabled={retrying.has(m.id)}>
              {retrying.has(m.id) ? "Retrying…" : "Retry"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
