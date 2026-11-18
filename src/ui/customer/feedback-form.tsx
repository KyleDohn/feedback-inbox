"use client";

import { useState, type SyntheticEvent } from "react";
import { Button } from "@/ui/components/button";
import { Field, Input, Textarea } from "@/ui/components/field";
import { Panel } from "@/ui/components/panel";
import { useToast } from "@/ui/components/toast";
import { apiFetch } from "@/ui/identity/identity";

export function FeedbackForm({
  email,
  defaultName,
  defaultCompany,
  onSwitch,
}: {
  email: string;
  defaultName: string;
  defaultCompany: string;
  onSwitch: () => void;
}) {
  const [name, setName] = useState(defaultName);
  const [company, setCompany] = useState(defaultCompany);
  const [body, setBody] = useState("");
  // One key per draft, so a double submit or a retry stores one message.
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const toast = useToast();

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setSending(true);
    setErrors({});
    try {
      const res = await apiFetch("/api/inbound/form", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, email, company: company || undefined, body, idempotency_key: key }),
      });
      if (res.status === 400) {
        setErrors((await res.json()).fields ?? {});
        return;
      }
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      setBody("");
      setKey(crypto.randomUUID());
      toast("Feedback sent. It shows under Your submissions.");
    } catch {
      toast("Couldn't send your feedback. Check your connection and send it again.", "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <Panel className="grid gap-3.5 p-4.5">
      <Field label="Name" error={errors.name}>
        <Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} aria-invalid={!!errors.name} />
      </Field>
      <Field label="Email" error={errors.email}>
        <Input value={email} readOnly aria-readonly />
      </Field>
      <Field label="Company" hint="Optional" error={errors.company}>
        <Input value={company} onChange={(e) => setCompany(e.target.value)} maxLength={200} />
      </Field>
      <Field label="Your feedback" error={errors.body}>
        <Textarea customer value={body} onChange={(e) => setBody(e.target.value)} required maxLength={10_000} rows={5} aria-invalid={!!errors.body} />
      </Field>
      <div className="flex flex-wrap items-center gap-2.5">
        <Button type="submit" variant="primary" disabled={sending}>
          {sending ? "Sending…" : "Send feedback"}
        </Button>
        <Button variant="ghost" onClick={onSwitch}>
          Send as email instead
        </Button>
      </div>
      </Panel>
    </form>
  );
}
