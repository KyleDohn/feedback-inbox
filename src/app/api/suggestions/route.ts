import { forbidden, requireRole } from "@/access/role";
import { getDb } from "@/db/client";
import { listSuggestions, SUGGESTION_SORTS, type SuggestionSort } from "@/queries/suggestions";

export const dynamic = "force-dynamic";

/** PM only: suggestions with people, orgs and mentions. `?sort=people|orgs|mentions|newest` (default people). */
export async function GET(req: Request): Promise<Response> {
  if (!requireRole(req, ["pm"])) return forbidden();
  const sort = new URL(req.url).searchParams.get("sort") ?? "people";
  if (!(SUGGESTION_SORTS as readonly string[]).includes(sort)) {
    return Response.json(
      { error: "validation", fields: { sort: `must be one of ${SUGGESTION_SORTS.join(", ")}` } },
      { status: 400 },
    );
  }
  return Response.json({ suggestions: await listSuggestions(getDb(), sort as SuggestionSort) });
}
