import { forbidden, requireRole } from "@/access/role";
import { getDb } from "@/db/client";
import { listFailedMessages } from "@/queries/messages";

export const dynamic = "force-dynamic";

/** PM only: failed messages for the Needs attention strip. */
export async function GET(req: Request): Promise<Response> {
  if (!requireRole(req, ["pm"])) return forbidden();
  return Response.json({ messages: await listFailedMessages(getDb()) });
}
