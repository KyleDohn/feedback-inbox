import { forbidden, requireRole } from "@/access/role";
import { jsonBody, uuidList, validation } from "@/api/http";
import { setRoadmapOrder } from "@/curation/curation";
import { getDb } from "@/db/client";
import { listRoadmap } from "@/queries/suggestions";

export const dynamic = "force-dynamic";

/** PM only: roadmap suggestions in order, with rank counts. */
export async function GET(req: Request): Promise<Response> {
  if (!requireRole(req, ["pm"])) return forbidden();
  return Response.json({ suggestions: await listRoadmap(getDb()) });
}

/**
 * PM only: `{ids}` sets the whole roadmap order. It must be exactly the current roadmap, or it
 * answers 409 `roadmap_changed` and the client reloads.
 */
export async function PUT(req: Request): Promise<Response> {
  if (!requireRole(req, ["pm"])) return forbidden();
  const raw = (await jsonBody(req))?.ids;
  const ids = Array.isArray(raw) && raw.length === 0 ? [] : uuidList(raw);
  if (!ids || (Array.isArray(raw) && ids.length !== raw.length)) return validation({ ids: "the roadmap's suggestion ids, each once" });

  const result = await setRoadmapOrder(getDb(), ids);
  console.log("[curation] roadmap order", { count: ids.length, outcome: result.outcome });
  if (result.outcome === "mismatch") return Response.json({ error: "roadmap_changed" }, { status: 409 });
  return Response.json({ ordered: true });
}
