import { forbidden, requireRole } from "@/access/role";
import { isUuid, notFound } from "@/api/http";
import { getDb } from "@/db/client";
import { getSuggestion } from "@/queries/suggestions";
import { listSalesVoters } from "@/votes/votes";

export const dynamic = "force-dynamic";

/** Sales and the PM: a suggestion's votes as `{id, label, castByRole}` only (D-148). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (!requireRole(req, ["sales", "pm"])) return forbidden();
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const db = getDb();
  if (!(await getSuggestion(db, id))) return notFound();
  return Response.json({ votes: await listSalesVoters(db, id) });
}
