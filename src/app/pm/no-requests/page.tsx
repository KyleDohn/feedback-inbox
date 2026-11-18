"use client";

import Link from "next/link";
import { apiFetch, useRole } from "@/ui/identity";
import { jsonOrThrow, usePoll } from "@/ui/use-poll";

type NoRequestMessage = {
  id: string;
  source: "email" | "form";
  subject: string | null;
  cleanBody: string | null;
  reason: string | null;
  receivedAt: string;
  sender: { name: string; email: string };
  org: { name: string; domain: string } | null;
};

type NoRequests = { windowDays: number; count: number; messages: NoRequestMessage[] };

/** Read-only list of messages with no product request. They're counted, never triaged (PRD "Not doing"). */
export default function NoRequestsPage() {
  const [role] = useRole();
  const { data, error } = usePoll(
    () => apiFetch("/api/no-requests").then((r) => jsonOrThrow<NoRequests>(r)),
    [role],
  );

  return (
    <section>
      <p>
        <Link href="/pm">← Suggestions</Link>
      </p>
      <h1>No product request</h1>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p>Loading…</p>}
      {data && data.count === 0 && (
        <p>No messages without a product request in the last {data.windowDays} days.</p>
      )}
      {data && data.count > 0 && (
        <p>
          {data.count} {data.count === 1 ? "message" : "messages"} in the last {data.windowDays} days had nothing to add
          to a suggestion. They&apos;re listed here for reference only.
        </p>
      )}
      {data && data.messages.length > 0 && (
        <table>
          <thead>
            <tr>
              <th align="left">Received</th>
              <th align="left">From</th>
              <th align="left">Channel</th>
              <th align="left">Why</th>
              <th align="left">Message</th>
            </tr>
          </thead>
          <tbody>
            {data.messages.map((m) => (
              <tr key={m.id} style={{ verticalAlign: "top" }}>
                <td>{new Date(m.receivedAt).toLocaleString()}</td>
                <td>
                  {m.sender.name}
                  <br />
                  <small>{m.org ? m.org.name : m.sender.email}</small>
                </td>
                <td>{m.source}</td>
                <td>{m.reason}</td>
                <td style={{ whiteSpace: "pre-wrap" }}>
                  {m.subject && <strong>{m.subject}{"\n"}</strong>}
                  {m.cleanBody}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
