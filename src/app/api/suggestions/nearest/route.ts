import { forbidden, requireRole } from "@/access/role";
import { uuidList, validation } from "@/api/http";
import { getDb } from "@/db/client";
import { nearestSuggestions } from "@/queries/suggestions";

export const dynamic = "force-dynamic";

/**
 * PM only: the 5 suggestions nearest the average embedding of `?request_ids=…`, leaving out the
 * ones those requests are already in. The move picker shows them as "Suggested". No score is
 * returned, since the PM sees only the order (issue 08, Q13).
 */
export async function GET(req: Request): Promise<Response> {
  if (!requireRole(req, ["pm"])) return forbidden();
  const ids = uuidList(new URL(req.url).searchParams.getAll("request_ids"));
  if (!ids) return validation({ request_ids: "one or more request ids" });
  return Response.json({ suggestions: await nearestSuggestions(getDb(), ids) });
}
