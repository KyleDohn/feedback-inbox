import { forbidden, requireRole } from "@/access/role";
import { getDb } from "@/db/client";
import { retryMessage } from "@/pipeline/recovery";
import { getProducerBoss } from "@/queue/boss";
import { bossJobQueue } from "@/queue/job-queue";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * PM only: retries a failed message from the stage it failed in. Idempotent: a message that
 * isn't failed (for example, already retried) answers 200 with `retried: false` and its status.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (!requireRole(req, ["pm"])) return forbidden();
  const { id } = await params;
  if (!UUID.test(id)) return Response.json({ error: "not_found" }, { status: 404 });

  const result = await retryMessage({ db: getDb(), queue: bossJobQueue(await getProducerBoss()) }, id);
  if (result.outcome === "missing") return Response.json({ error: "not_found" }, { status: 404 });
  console.log("[retry]", { messageId: id, outcome: result.outcome, status: result.status });
  return Response.json({ message_id: id, status: result.status, retried: result.outcome === "retried" });
}
