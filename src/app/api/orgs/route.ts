import { forbidden, requireRole } from "@/access/role";
import { validation } from "@/api/http";
import { getDb } from "@/db/client";
import { searchOrgs } from "@/votes/votes";

export const dynamic = "force-dynamic";

/**
 * Sales and the PM: up to 10 organizations whose name or domain contains `?q=`, ignoring case, by
 * name. For the vote picker. Organizations are companies, not contacts, so sales may see them.
 */
export async function GET(req: Request): Promise<Response> {
  if (!requireRole(req, ["sales", "pm"])) return forbidden();
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  if (q.length > 200) return validation({ q: "at most 200 characters" });
  return Response.json({ orgs: await searchOrgs(getDb(), q) });
}
