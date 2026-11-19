import { forbidden, requireRole } from "@/access/role";
import { getDb } from "@/db/client";
import { listSalesSuggestions } from "@/queries/sales";

export const dynamic = "force-dynamic";

/**
 * Sales and the PM: every suggestion's title, status and rank counts, plus the roadmap in the PM's
 * order. Never message bodies, quotes, names or emails.
 */
export async function GET(req: Request): Promise<Response> {
  if (!requireRole(req, ["sales", "pm"])) return forbidden();
  return Response.json(await listSalesSuggestions(getDb()));
}
