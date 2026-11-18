export type RequestSort = "newest" | "oldest" | "sender" | "org";

type Sortable = { id: string; senderName: string; org: string | null; receivedAt: string };

const byDate = (a: Sortable, b: Sortable) => a.receivedAt.localeCompare(b.receivedAt) || a.id.localeCompare(b.id);

/**
 * Sorts a suggestion's requests on the client. Sender and org sort alphabetically, newest first
 * within each. Free-mail senders (no org) sort after every org.
 */
export function sortRequests<T extends Sortable>(rows: T[], sort: RequestSort): T[] {
  const out = [...rows];
  const newest = (a: T, b: T) => -byDate(a, b);
  switch (sort) {
    case "newest":
      return out.sort(newest);
    case "oldest":
      return out.sort(byDate);
    case "sender":
      return out.sort((a, b) => a.senderName.localeCompare(b.senderName) || newest(a, b));
    case "org":
      return out.sort((a, b) => (a.org === null ? 1 : 0) - (b.org === null ? 1 : 0) || (a.org ?? "").localeCompare(b.org ?? "") || newest(a, b));
  }
}
