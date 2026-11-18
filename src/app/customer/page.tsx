"use client";

import { useState, type SyntheticEvent } from "react";
import { apiFetch, usePersonEmail, useRole } from "@/ui/identity";
import { jsonOrThrow, usePoll } from "@/ui/use-poll";
import { SendAsEmail } from "./send-as-email";

type MyMessage = { id: string; source: string; preview: string; status: string; receivedAt: string };

export default function CustomerPage() {
  const [role] = useRole();
  const [email, setEmail] = usePersonEmail();

  if (role !== "customer") {
    return (
      <section>
        <h1>Send feedback</h1>
        <p role="alert">This page is for the Customer role. Switch role above.</p>
      </section>
    );
  }

  return (
    <section>
      <h1>Send feedback</h1>
      <label>
        Acting as (email):{" "}
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value.trim())} placeholder="you@company.com" />
      </label>
      {email ? (
        <>
          <FeedbackForm key={email} email={email} />
          <SendAsEmail key={`eml-${email}`} email={email} />
          <MySubmissions email={email} role={role} />
        </>
      ) : (
        <p>Enter the email you&apos;re acting as to send feedback and see your submissions.</p>
      )}
    </section>
  );
}

function FeedbackForm({ email }: { email: string }) {
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [body, setBody] = useState("");
  // One key per draft, so a double submit or a retry stores one message.
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");

  async function submit(e: SyntheticEvent) {
    e.preventDefault();
    setSending(true);
    setErrors({});
    setNotice("");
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
      setNotice("Thanks, we've received your feedback.");
    } catch {
      setNotice("Couldn't send your feedback. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ display: "grid", gap: 8, maxWidth: 520, marginTop: 16 }}>
      <Field label="Name" error={errors.name}>
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} />
      </Field>
      <Field label="Email" error={errors.email}>
        <input value={email} readOnly aria-readonly />
      </Field>
      <Field label="Company (optional)" error={errors.company}>
        <input value={company} onChange={(e) => setCompany(e.target.value)} maxLength={200} />
      </Field>
      <Field label="Your feedback" error={errors.body}>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} required maxLength={10_000} rows={5} />
      </Field>
      <button type="submit" disabled={sending}>
        {sending ? "Sending…" : "Send"}
      </button>
      {notice && <p role="status">{notice}</p>}
    </form>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label style={{ display: "grid", gap: 4 }}>
      {label}
      {children}
      {error && <small role="alert">{error}</small>}
    </label>
  );
}

function MySubmissions({ email, role }: { email: string; role: string }) {
  const { data, error } = usePoll(
    () => apiFetch("/api/my/messages").then((r) => jsonOrThrow<{ messages: MyMessage[] }>(r)),
    [email, role],
  );

  return (
    <section style={{ marginTop: 24 }}>
      <h2>Your submissions</h2>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p>Loading…</p>}
      {data && data.messages.length === 0 && <p>Nothing sent yet.</p>}
      {data && data.messages.length > 0 && (
        <ul>
          {data.messages.map((m) => (
            <li key={m.id}>
              <strong>{m.status}</strong> · {m.source} · {new Date(m.receivedAt).toLocaleString()} · {m.preview.slice(0, 80)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
