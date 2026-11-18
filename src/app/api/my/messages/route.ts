import { forbidden, requireRole } from "@/access/role";
import { getDb } from "@/db/client";
import { listMessagesForPerson } from "@/queries/messages";

export const dynamic = "force-dynamic";

/**
 * The caller's own submissions. Scoped to `x-person-email`, never a query parameter. A failed
 * message shows as `delayed`: the customer never sees failures or error codes (D-056).
 */
export async function GET(req: Request): Promise<Response> {
  const caller = requireRole(req, ["customer"]);
  if (!caller) return forbidden();
  const rows = await listMessagesForPerson(getDb(), caller.email);
  return Response.json({
    messages: rows.map((m) => ({ ...m, status: m.status === "failed" ? "delayed" : m.status })),
  });
}
