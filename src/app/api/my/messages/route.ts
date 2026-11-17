import { forbidden, requireRole } from "@/access/role";
import { getDb } from "@/db/client";
import { listMessagesForPerson } from "@/queries/messages";

export const dynamic = "force-dynamic";

/** The caller's own submissions. Scoped to `x-person-email`, never a query parameter. */
export async function GET(req: Request): Promise<Response> {
  const caller = requireRole(req, ["customer"]);
  if (!caller) return forbidden();
  return Response.json({ messages: await listMessagesForPerson(getDb(), caller.email) });
}
