"use client";

import { CustomerWords } from "@/ui/components/customer-words";
import { formatDateTime, plural } from "@/ui/components/format";
import { BackLink, PageHeader } from "@/ui/components/page";
import { Empty, ErrorState, Loading } from "@/ui/components/states";
import { Table, Td, Th } from "@/ui/components/table";
import { jsonOrThrow, usePoll } from "@/ui/hooks/use-poll";
import { apiFetch, useRole } from "@/ui/identity/identity";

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

const CHANNEL: Record<string, string> = { email: "Email", form: "Form" };

type NoRequests = { windowDays: number; count: number; messages: NoRequestMessage[] };

/** Read-only list of messages with no product request. They're counted, never triaged (PRD "Not doing"). */
export function NoRequestsList() {
  const [role] = useRole();
  const { data, error } = usePoll(
    `no-requests:${role}`,
    () => apiFetch("/api/no-requests").then((r) => jsonOrThrow<NoRequests>(r)),
  );

  return (
    <>
      <BackLink href="/pm">Back to suggestions</BackLink>
      <PageHeader title="No product request">
        {data && data.count > 0 &&
          `${plural(data.count, "message", "messages")} in the last ${data.windowDays} days had nothing to add to a suggestion. They're listed here for reference only.`}
      </PageHeader>
      {error && <ErrorState>{error}</ErrorState>}
      {!data && !error && <Loading label="Loading messages" />}
      {data && data.count === 0 && (
        <Empty title={`Nothing in the last ${data.windowDays} days`}>Messages without a product request, such as thank-yous and invoices, are listed here.</Empty>
      )}
      {data && data.messages.length > 0 && (
        <Table minWidth="lg">
          <thead>
            <tr>
              <Th>Received</Th>
              <Th>From</Th>
              <Th>Channel</Th>
              <Th>Why</Th>
              <Th>Message</Th>
            </tr>
          </thead>
          <tbody>
            {data.messages.map((m) => (
              <tr key={m.id}>
                <Td className="whitespace-nowrap text-md text-muted">{formatDateTime(m.receivedAt)}</Td>
                <Td>
                  {m.sender.name}
                  <span className="block text-sm text-muted">{m.org ? m.org.name : m.sender.email}</span>
                </Td>
                <Td className="text-md">{CHANNEL[m.source] ?? m.source}</Td>
                <Td className="min-w-48 text-md">{m.reason}</Td>
                <Td className="min-w-80">
                  {m.subject && <span className="block font-semibold">{m.subject}</span>}
                  <CustomerWords className="whitespace-pre-wrap">{m.cleanBody}</CustomerWords>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
