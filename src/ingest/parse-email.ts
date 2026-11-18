import { simpleParser } from "mailparser";
import { z } from "zod";

export type EmailHeaders = {
  messageId: string;
  fromEmail: string;
  fromName: string | null;
  subject: string | null;
};

export type ParsedEmail = { ok: true; headers: EmailHeaders } | { ok: false; detail: string };

const address = z.email();

/**
 * Reads only what ingest needs from a raw `.eml`: Message-ID, From and Subject. The body is
 * cleaned later, in the pipeline. An email we can't deduplicate or attribute, or one with no
 * body at all, is malformed.
 */
export async function parseEmailHeaders(raw: string): Promise<ParsedEmail> {
  if (raw.trim() === "") return { ok: false, detail: "The request body is empty. Send the raw email (.eml)." };
  let parsed;
  try {
    parsed = await simpleParser(raw, { skipImageLinks: true, skipTextLinks: true });
  } catch {
    return { ok: false, detail: "The email could not be parsed as MIME." };
  }

  const messageId = parsed.messageId?.trim();
  if (!messageId && !parsed.from) {
    return { ok: false, detail: "This doesn't look like an email: it has no From or Message-ID header." };
  }
  if (!messageId) return { ok: false, detail: "The email has no Message-ID header." };

  const from = parsed.from?.value[0];
  if (!from?.address) return { ok: false, detail: "The email has no From address." };
  if (!address.safeParse(from.address).success) {
    return { ok: false, detail: "The From address isn't a valid email address." };
  }

  const hasBody = (parsed.text ?? "").trim() !== "" || (typeof parsed.html === "string" && parsed.html.trim() !== "");
  if (!hasBody) return { ok: false, detail: "The email has no body text." };

  return {
    ok: true,
    headers: {
      messageId,
      fromEmail: from.address.toLowerCase(),
      fromName: from.name?.trim() || null,
      subject: parsed.subject?.trim() || null,
    },
  };
}
