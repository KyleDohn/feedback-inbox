"use client";

import { useState } from "react";
import { Field, Input } from "@/ui/components/field";
import { PageHeader } from "@/ui/components/page";
import { Empty, ErrorState } from "@/ui/components/states";
import { usePersonEmail, useRole } from "@/ui/identity/identity";
import { FeedbackForm } from "./feedback-form";
import { MySubmissions } from "./my-submissions";
import { SendAsEmail } from "./send-as-email";

export function CustomerView() {
  const [role] = useRole();
  const [email, setEmail] = usePersonEmail();
  const [mode, setMode] = useState<"form" | "email">("form");

  if (role !== "customer") {
    return (
      <>
        <PageHeader title="Send feedback" />
        <ErrorState>This page is for the Customer role. Switch to Customer under Viewing as.</ErrorState>
      </>
    );
  }

  return (
    <div className="flex flex-wrap items-start gap-8">
      <section aria-labelledby="send" className="flex min-w-0 flex-[1_1_25rem] flex-col gap-4">
        <PageHeader title={<span id="send">Send feedback</span>} />
        <Field label="Acting as" hint="The email you send from">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value.trim())} placeholder="you@company.example" />
        </Field>
        {!email && <Empty title="Who are you sending as?">Enter an email above to send feedback and see your submissions.</Empty>}
        {/* Both stay mounted, so switching keeps each draft. */}
        {email && (
          <>
            <div hidden={mode !== "form"}>
              <FeedbackForm key={email} email={email} onSwitch={() => setMode("email")} />
            </div>
            <div hidden={mode !== "email"}>
              <SendAsEmail key={`eml-${email}`} email={email} onSwitch={() => setMode("form")} />
            </div>
          </>
        )}
      </section>
      {email && <MySubmissions email={email} role={role} />}
    </div>
  );
}
