"use client";

import { apiFetch, useRole } from "@/ui/identity";
import { jsonOrThrow, usePoll } from "@/ui/use-poll";

type Suggestion = { id: string; title: string; status: string; mentions: number; createdAt: string };

export default function PmPage() {
  const [role] = useRole();
  const { data, error } = usePoll(
    () => apiFetch("/api/suggestions").then((r) => jsonOrThrow<{ suggestions: Suggestion[] }>(r)),
    [role],
  );

  return (
    <section>
      <h1>Suggestions</h1>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p>Loading…</p>}
      {data && data.suggestions.length === 0 && <p>No suggestions yet.</p>}
      {data && data.suggestions.length > 0 && (
        <table>
          <thead>
            <tr>
              <th align="left">Title</th>
              <th align="right">Mentions</th>
              <th align="left">Status</th>
            </tr>
          </thead>
          <tbody>
            {data.suggestions.map((s) => (
              <tr key={s.id}>
                <td>{s.title}</td>
                <td align="right">{s.mentions}</td>
                <td>{s.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
