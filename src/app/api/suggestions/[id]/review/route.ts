import { forbidden, requireRole } from "@/access/role";
import { isUuid, notFound } from "@/api/http";
import { markReviewed } from "@/curation/curation";
import { getDb } from "@/db/client";

/** PM only: the detail view posts this when it opens. Sets `reviewed_at` the first time only. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (!requireRole(req, ["pm"])) return forbidden();
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const result = await markReviewed(getDb(), id);
  return result.outcome === "reviewed" ? Response.json({ reviewed: true }) : notFound();
}
