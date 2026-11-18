import { forbidden, requireRole } from "@/access/role";
import { getDb } from "@/db/client";
import { listNoRequestMessages } from "@/queries/messages";

export const dynamic = "force-dynamic";

const WINDOW_DAYS = 7;

/** PM only: messages with no product request in the last 7 days, as a count and a read-only list. */
export async function GET(req: Request): Promise<Response> {
  if (!requireRole(req, ["pm"])) return forbidden();
  const since = new Date(Date.now() - WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const rows = await listNoRequestMessages(getDb(), since);
  return Response.json({ windowDays: WINDOW_DAYS, count: rows.length, messages: rows });
}
