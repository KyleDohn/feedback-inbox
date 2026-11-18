import { forbidden, requireRole } from "@/access/role";
import { isUuid, jsonBody, notFound, uuidList, validation } from "@/api/http";
import { moveRequests } from "@/curation/curation";
import { getDb } from "@/db/client";

/**
 * PM only: `{request_ids, suggestion_id}` moves the requests into an existing suggestion as
 * PM-placed. Answers `{moved, deleted}`, where `deleted` lists the suggestions it emptied.
 * Repeating it is a no-op (`moved: 0`).
 */
export async function POST(req: Request): Promise<Response> {
  if (!requireRole(req, ["pm"])) return forbidden();
  const body = await jsonBody(req);
  const requestIds = uuidList(body?.request_ids);
  const target = body?.suggestion_id;
  if (!requestIds || !isUuid(target)) {
    return validation({
      ...(!requestIds && { request_ids: "one or more request ids" }),
      ...(!isUuid(target) && { suggestion_id: "a suggestion id" }),
    });
  }

  const result = await moveRequests(getDb(), requestIds, target);
  if (result.outcome !== "moved") return notFound();
  console.log("[curation] move", { suggestionId: target, requests: requestIds.length, moved: result.moved, deleted: result.deleted.length });
  return Response.json({ moved: result.moved, deleted: result.deleted });
}
