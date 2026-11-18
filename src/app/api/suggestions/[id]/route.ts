import { forbidden, requireRole } from "@/access/role";
import { getDb } from "@/db/client";
import { listRequestsForSuggestion } from "@/queries/requests";
import { getSuggestion } from "@/queries/suggestions";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notFound = () => Response.json({ error: "not_found" }, { status: 404 });

/** PM only: one suggestion with its rank counts and its requests, each with the model's match reason. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (!requireRole(req, ["pm"])) return forbidden();
  const { id } = await params;
  if (!UUID.test(id)) return notFound();

  const db = getDb();
  const suggestion = await getSuggestion(db, id);
  if (!suggestion) return notFound();
  return Response.json({ suggestion, requests: await listRequestsForSuggestion(db, id) });
}
