import { forbidden, requireRole } from "@/access/role";
import { getDb } from "@/db/client";
import { listSalesSuggestions } from "@/queries/sales";
import { SUGGESTION_SORTS, type SuggestionSort } from "@/queries/suggestions";
import { validation } from "@/api/http";

export const dynamic = "force-dynamic";

/**
 * Sales and the PM: every suggestion's title, status and rank counts, plus the roadmap in the PM's
 * order. Never message bodies, quotes, names or emails. `?sort=people|orgs|mentions|newest`
 * (default people).
 */
export async function GET(req: Request): Promise<Response> {
  if (!requireRole(req, ["sales", "pm"])) return forbidden();
  const sort = new URL(req.url).searchParams.get("sort") ?? "people";
  if (!(SUGGESTION_SORTS as readonly string[]).includes(sort)) {
    return validation({ sort: `must be one of ${SUGGESTION_SORTS.join(", ")}` });
  }
  return Response.json(await listSalesSuggestions(getDb(), { sort: sort as SuggestionSort }));
}
