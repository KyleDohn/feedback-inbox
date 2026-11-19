import { forbidden, requireRole } from "@/access/role";
import { isUuid, jsonBody, notFound, validation } from "@/api/http";
import { SUGGESTION_STATUSES, updateSuggestion, type SuggestionStatus } from "@/curation/curation";
import { cleanTitle } from "@/curation/title";
import { getDb } from "@/db/client";
import { listRequestsForSuggestion } from "@/queries/requests";
import { getSuggestion } from "@/queries/suggestions";
import { listVotes } from "@/votes/votes";

export const dynamic = "force-dynamic";


/** PM only: one suggestion with its rank counts, its requests (each with the model's match reason) and its votes. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (!requireRole(req, ["pm"])) return forbidden();
  const { id } = await params;
  if (!isUuid(id)) return notFound();

  const db = getDb();
  const suggestion = await getSuggestion(db, id);
  if (!suggestion) return notFound();
  const [requests, votes] = await Promise.all([listRequestsForSuggestion(db, id), listVotes(db, id)]);
  return Response.json({ suggestion, requests, votes });
}

/**
 * PM only: `{title?, status?}` renames and/or sets the status. Joining the roadmap appends to its
 * end, and leaving closes up the gap. Answers the updated suggestion with its rank counts.
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (!requireRole(req, ["pm"])) return forbidden();
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const body = await jsonBody(req);
  const title = body?.title === undefined ? undefined : cleanTitle(body.title);
  const status = body?.status;
  const statusOk = status === undefined || (SUGGESTION_STATUSES as readonly unknown[]).includes(status);
  if (!body || title === null || !statusOk || (title === undefined && status === undefined)) {
    return validation({
      ...(title === null && { title: "1 to 200 characters" }),
      ...(!statusOk && { status: `one of ${SUGGESTION_STATUSES.join(", ")}` }),
      ...(title === undefined && status === undefined && { body: "a title or a status" }),
    });
  }

  const db = getDb();
  const result = await updateSuggestion(db, id, { title, status: status as SuggestionStatus | undefined });
  if (result.outcome === "missing") return notFound();
  console.log("[curation] update", { suggestionId: id, renamed: title !== undefined, status: status ?? null });
  return Response.json({ suggestion: await getSuggestion(db, id) });
}
