"use client";

import { useState, type SyntheticEvent } from "react";
import { Button } from "@/ui/components/button";
import { Field, Textarea } from "@/ui/components/field";
import { Listbox } from "@/ui/components/listbox";
import { Panel } from "@/ui/components/panel";
import { useToast } from "@/ui/components/toast";
import { apiFetch } from "@/ui/identity/identity";

// Synthetic `.eml` templates for the demo. Each load gets a fresh Message-ID, so sending the
// same draft twice shows that the webhook deduplicates.
type Template = { id: string; label: string; build: (from: string) => { subject: string; body: string } };

const TEMPLATES: Template[] = [
  {
    id: "single",
    label: "Single ask",
    build: () => ({
      subject: "Exporting reports",
      body: [
        "Hi team,",
        "",
        "Could you add CSV export to the reports page? We copy the tables into",
        "spreadsheets by hand every Monday.",
        "",
        "Thanks,",
        "Jordan",
      ].join("\n"),
    }),
  },
  {
    id: "thread",
    label: "Several asks, signature and quoted thread",
    build: (from) => ({
      subject: "Re: Your quarterly check-in",
      body: [
        "Thanks for the call. Two things came up with the team:",
        "",
        "1. A dark mode for the dashboard. People work late and it's very bright.",
        "2. Single sign-on with Okta, so we can stop managing passwords.",
        "",
        "Best regards,",
        "Jordan Avery",
        "Director of Operations",
        "100 Example Street, Springfield",
        "+1 (415) 555-0199",
        "",
        `On Mon, Nov 16, 2026 at 10:00 AM Account Team <accounts@inbox.test> wrote:`,
        "> Hi! Anything on your wish list before our check-in?",
        `> Reply to ${from} with ideas.`,
      ].join("\n"),
    }),
  },
  {
    id: "thanks",
    label: "Thank-you (no request)",
    build: () => ({ subject: "Thanks!", body: "Thanks, that fixed it. Have a great week!" }),
  },
];

function buildEml(template: Template, email: string): string {
  const domain = email.split("@")[1] ?? "example.test";
  const { subject, body } = template.build(email);
  return [
    `From: ${email}`,
    "To: feedback@inbox.test",
    `Subject: ${subject}`,
    `Message-ID: <${crypto.randomUUID()}@${domain}>`,
    `Date: ${new Date().toUTCString()}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "",
    body,
  ].join("\r\n");
}

function fromAddress(eml: string): string | null {
  const line = eml.match(/^From:\s*(.*)$/im)?.[1] ?? "";
  return line.match(/<([^>]+)>/)?.[1]?.trim().toLowerCase() ?? (line.trim().toLowerCase() || null);
}

export function SendAsEmail({ email, onSwitch }: { email: string; onSwitch: () => void }) {
  const [templateId, setTemplateId] = useState(TEMPLATES[0].id);
  const [eml, setEml] = useState(() => buildEml(TEMPLATES[0], email));
  const [sending, setSending] = useState(false);
  const toast = useToast();

  function load(id: string) {
    const template = TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];
    setTemplateId(template.id);
    setEml(buildEml(template, email));
  }

  async function send(e: SyntheticEvent) {
    e.preventDefault();
    setSending(true);
    try {
      const res = await apiFetch("/api/inbound/email", {
        method: "POST",
        headers: { "content-type": "message/rfc822" },
        body: eml.replace(/\r?\n/g, "\r\n"),
      });
      if (res.status === 400 || res.status === 413) {
        toast(`Email not accepted: ${(await res.json()).detail}`, "error");
        return;
      }
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      toast(res.status === 201 ? "Email received. It shows under Your submissions." : "Already received. This Message-ID was sent before.");
    } catch {
      toast("Couldn't send the email. Check your connection and send it again.", "error");
    } finally {
      setSending(false);
    }
  }

  const from = fromAddress(eml);
  const notMine = from !== null && from !== email.toLowerCase();

  return (
    <form onSubmit={send}>
      <Panel className="grid gap-3.5 p-4.5">
        <p className="m-0 text-md text-muted">Posts a raw email to the inbound webhook, the way an email provider would.</p>
        <div className="grid gap-1 text-md font-semibold">
          <span aria-hidden>Template</span>
          <Listbox label="Template" value={templateId} options={TEMPLATES.map((t) => ({ value: t.id, label: t.label }))} onChange={load} className="font-normal" />
        </div>
        <Field label="Raw email (.eml)">
          <Textarea value={eml} onChange={(e) => setEml(e.target.value)} rows={16} spellCheck={false} className="font-mono text-sm" />
        </Field>
        {notMine && (
          <p role="note" className="m-0 text-sm text-attention">
            The From address isn&apos;t {email}, so this email won&apos;t appear in your submissions.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <Button type="submit" variant="primary" disabled={sending}>
            {sending ? "Sending…" : "Send email"}
          </Button>
          <Button onClick={() => load(templateId)}>New Message-ID</Button>
          <Button variant="ghost" onClick={onSwitch}>
            Use the form instead
          </Button>
        </div>
      </Panel>
    </form>
  );
}
