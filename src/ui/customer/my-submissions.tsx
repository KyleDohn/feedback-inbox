"use client";

import { Badge } from "@/ui/components/badge";
import { CustomerWords } from "@/ui/components/customer-words";
import { formatDateTime } from "@/ui/components/format";
import { Panel, PanelRow } from "@/ui/components/panel";
import { Empty, ErrorState, Loading } from "@/ui/components/states";
import { jsonOrThrow, usePoll } from "@/ui/hooks/use-poll";
import { apiFetch } from "@/ui/identity/identity";
import { customerStatusLabel } from "./status-label";

type MyMessage = { id: string; source: string; preview: string; status: string; receivedAt: string };

const SOURCE: Record<string, string> = { form: "Form", email: "Email" };

export function MySubmissions({ email, role }: { email: string; role: string }) {
  const { data, error } = usePoll(
    `my-messages:${role}:${email}`,
    () => apiFetch("/api/my/messages").then((r) => jsonOrThrow<{ messages: MyMessage[] }>(r)),
  );

  return (
    <section aria-labelledby="mine" className="flex min-w-0 flex-[1_1_22rem] flex-col gap-3">
      <h2 id="mine" className="m-0 text-lg">
        Your submissions
      </h2>
      {error && <ErrorState>{error}</ErrorState>}
      {!data && !error && <Loading label="Loading your submissions" />}
      {data && data.messages.length === 0 && <Empty title="Nothing sent yet">What you send appears here, with its status.</Empty>}
      {data && data.messages.length > 0 && (
        <>
          <Panel as="ul">
            {data.messages.map((m) => {
              const status = customerStatusLabel(m.status);
              return (
                <PanelRow key={m.id} className="grid gap-1.5 px-4 py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <Badge tone={status.tone} dot>
                      {status.label}
                    </Badge>
                    <span className="text-sm text-muted">
                      {SOURCE[m.source] ?? m.source}, {formatDateTime(m.receivedAt)}
                    </span>
                  </div>
                  <CustomerWords clamp>{m.preview}</CustomerWords>
                </PanelRow>
              );
            })}
          </Panel>
          <p className="m-0 text-sm text-muted">Updates every few seconds.</p>
        </>
      )}
    </section>
  );
}
