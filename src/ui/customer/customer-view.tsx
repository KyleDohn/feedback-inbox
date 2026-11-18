"use client";

import { useEffect, useState } from "react";
import { Field, Input } from "@/ui/components/field";
import { Listbox } from "@/ui/components/listbox";
import { PageHeader } from "@/ui/components/page";
import { Empty, ErrorState } from "@/ui/components/states";
import { usePersonEmail, useRole } from "@/ui/identity/identity";
import { FeedbackForm } from "./feedback-form";
import { MySubmissions } from "./my-submissions";
import { PERSONAS, findPersona } from "./personas";
import { SendAsEmail } from "./send-as-email";

export function CustomerView() {
  const [role] = useRole();
  const [email, setEmail] = usePersonEmail();
  const [mode, setMode] = useState<"form" | "email">("form");
  // "Other email…" was picked: show a free-text address field.
  const [custom, setCustom] = useState(false);
  const persona = findPersona(email);

  // Start the demo as the first sample customer, so the form shows straight away.
  useEffect(() => {
    if (role === "customer" && !email && !custom) setEmail(PERSONAS[0].email);
  }, [role, email, custom, setEmail]);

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
        <div className="grid gap-1 text-md font-semibold">
          <span aria-hidden>Acting as</span>
          <Listbox
            label="Acting as"
            className="font-normal"
            value={custom || !persona ? "other" : persona.email}
            options={[
              ...PERSONAS.map((p) => ({ value: p.email, label: p.name, hint: p.company ? `${p.email}, ${p.company}` : p.email })),
              { value: "other", label: "Other email…", hint: "Type any address" },
            ]}
            onChange={(v) => {
              if (v === "other") {
                setCustom(true);
                setEmail("");
              } else {
                setCustom(false);
                setEmail(v);
              }
            }}
          />
        </div>
        {(custom || (email && !persona)) && (
          <Field label="Email address">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value.trim())} placeholder="you@company.example" autoFocus={custom} />
          </Field>
        )}
        {!email && <Empty title="Who are you sending as?">Type an email address above to send feedback and see your submissions.</Empty>}
        {/* Both stay mounted, so switching keeps each draft. */}
        {email && (
          <>
            <div hidden={mode !== "form"}>
              <FeedbackForm key={email} email={email} defaultName={persona?.name ?? ""} defaultCompany={persona?.company ?? ""} onSwitch={() => setMode("email")} />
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
