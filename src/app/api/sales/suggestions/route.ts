import { forbidden, requireRole } from "@/access/role";
import { getDb } from "@/db/client";
import { listSalesSuggestions } from "@/queries/sales";
import { SUGGESTION_SORTS, type SuggestionSort } from "@/queries/suggestions";
import { validation } from "@/api/http";

export const dynamic = "force-dynamic";

/**
 * Sales and the PM: every suggestion's title, status and rank counts, plus the roadmap in the PM's
 * order. Never message bodies, quotes, names or emails. `?sort=people|orgs|mentions|newest`
 * (default people). `?q=` keeps titles containing the text, ignoring case; it doesn't filter the roadmap.
 */
export async function GET(req: Request): Promise<Response> {
  if (!requireRole(req, ["sales", "pm"])) return forbidden();
  const params = new URL(req.url).searchParams;
  const sort = params.get("sort") ?? "people";
  const q = (params.get("q") ?? "").trim();
  const sortOk = (SUGGESTION_SORTS as readonly string[]).includes(sort);
  if (!sortOk || q.length > 200) {
    return validation({
      ...(!sortOk && { sort: `must be one of ${SUGGESTION_SORTS.join(", ")}` }),
      ...(q.length > 200 && { q: "at most 200 characters" }),
    });
  }
  return Response.json(await listSalesSuggestions(getDb(), { sort: sort as SuggestionSort, q: q || undefined }));
}
