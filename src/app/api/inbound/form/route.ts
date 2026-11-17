import { getDb } from "@/db/client";
import { parseFormRequest } from "@/ingest/form-schema";
import { ingestForm } from "@/ingest/ingest-form";
import { getProducerBoss } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";

export async function POST(req: Request): Promise<Response> {
  const raw = await req.json().catch(() => null);
  const parsed = parseFormRequest(raw);
  if (!parsed.ok) {
    return Response.json({ error: "validation", fields: parsed.fields }, { status: 400 });
  }

  const result = await ingestForm({ db: getDb(), queue: bossJobQueue(await getProducerBoss()) }, parsed.input);
  console.log("[ingest] form", { messageId: result.messageId, isNew: result.isNew });
  return Response.json(
    { message_id: result.messageId, status: result.status },
    { status: result.isNew ? 201 : 200 },
  );
}
