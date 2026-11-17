import { forbidden, requireRole } from "@/access/role";
import { getDb } from "@/db/client";
import { listSuggestions } from "@/queries/suggestions";

export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
  if (!requireRole(req, ["pm"])) return forbidden();
  return Response.json({ suggestions: await listSuggestions(getDb()) });
}
