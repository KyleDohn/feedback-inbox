"use client";

import { useState, type SyntheticEvent } from "react";
import { apiFetch } from "@/ui/identity";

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

export function SendAsEmail({ email }: { email: string }) {
  const [templateId, setTemplateId] = useState(TEMPLATES[0].id);
  const [eml, setEml] = useState(() => buildEml(TEMPLATES[0], email));
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");

  function load(id: string) {
    const template = TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];
    setTemplateId(template.id);
    setEml(buildEml(template, email));
    setNotice("");
  }

  async function send(e: SyntheticEvent) {
    e.preventDefault();
    setSending(true);
    setNotice("");
    try {
      const res = await apiFetch("/api/inbound/email", {
        method: "POST",
        headers: { "content-type": "message/rfc822" },
        body: eml.replace(/\r?\n/g, "\r\n"),
      });
      if (res.status === 400 || res.status === 413) {
        setNotice(`Not accepted: ${(await res.json()).detail}`);
        return;
      }
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      setNotice(res.status === 201 ? "Email received." : "Already received. This Message-ID was sent before.");
    } catch {
      setNotice("Couldn't send the email. Please try again.");
    } finally {
      setSending(false);
    }
  }

  const from = fromAddress(eml);
  const notMine = from !== null && from !== email.toLowerCase();

  return (
    <form onSubmit={send} style={{ display: "grid", gap: 8, maxWidth: 720, marginTop: 24 }}>
      <h2>Send as email</h2>
      <p>Posts a raw email to the inbound webhook, the way an email provider would.</p>
      <label style={{ display: "grid", gap: 4 }}>
        Template
        <select value={templateId} onChange={(e) => load(e.target.value)}>
          {TEMPLATES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      <label style={{ display: "grid", gap: 4 }}>
        Raw email (.eml)
        <textarea
          value={eml}
          onChange={(e) => setEml(e.target.value)}
          rows={18}
          spellCheck={false}
          style={{ fontFamily: "monospace", fontSize: 13 }}
        />
      </label>
      {notMine && (
        <small role="note">The From address isn&apos;t {email}, so this email won&apos;t appear in your submissions.</small>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <button type="submit" disabled={sending}>
          {sending ? "Sending…" : "Send email"}
        </button>
        <button type="button" onClick={() => load(templateId)}>
          New Message-ID
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
    </form>
  );
}
