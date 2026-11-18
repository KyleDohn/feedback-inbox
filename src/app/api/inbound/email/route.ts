import { getDb } from "@/db/client";
import { ingestEmail } from "@/ingest/ingest-email";
import { getProducerBoss } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";

const MAX_BYTES = 1024 * 1024;
const ACCEPTED_TYPES = ["message/rfc822", "text/plain"];

/**
 * The inbound email webhook. The request body is the raw `.eml` (RFC822), the way an email
 * provider's inbound hook would deliver it. It deduplicates on Message-ID.
 */
export async function POST(req: Request): Promise<Response> {
  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!ACCEPTED_TYPES.includes(type)) {
    return Response.json(
      { error: "unsupported_media_type", detail: "Send the raw email as message/rfc822 or text/plain." },
      { status: 415 },
    );
  }

  const declared = Number(req.headers.get("content-length") ?? 0);
  const raw = declared > MAX_BYTES ? null : await req.text();
  if (raw === null || Buffer.byteLength(raw) > MAX_BYTES) {
    return Response.json({ error: "too_large", detail: "Emails are limited to 1 MB." }, { status: 413 });
  }

  const result = await ingestEmail({ db: getDb(), queue: bossJobQueue(await getProducerBoss()) }, raw);
  if (!result.ok) {
    console.log("[ingest] email rejected", { error: "malformed_email" });
    return Response.json({ error: "malformed_email", detail: result.detail }, { status: 400 });
  }

  console.log("[ingest] email", { messageId: result.messageId, isNew: result.isNew });
  return Response.json(
    { message_id: result.messageId, status: result.status },
    { status: result.isNew ? 201 : 200 },
  );
}
