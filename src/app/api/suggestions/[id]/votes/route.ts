import { forbidden, requireRole } from "@/access/role";
import { isUuid, jsonBody, notFound, validation } from "@/api/http";
import { getDb } from "@/db/client";
import { parseVoteRequest } from "@/votes/vote-schema";
import { castVote } from "@/votes/votes";

export const dynamic = "force-dynamic";

/**
 * Sales and the PM: +1 a suggestion for a customer. `{orgId} | {email, name?}`, plus an optional
 * `note`. 201 with the new vote, or 200 with the existing one when that customer already voted.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const caller = requireRole(req, ["sales", "pm"]);
  if (!caller) return forbidden();
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const parsed = parseVoteRequest(await jsonBody(req));
  if (!parsed.ok) return validation(parsed.fields);

  const result = await castVote(getDb(), { suggestionId: id, customer: parsed.customer, role: caller.role, note: parsed.note });
  if (result.outcome === "suggestion_missing" || result.outcome === "org_missing") return notFound();
  console.log("[votes] cast", { suggestionId: id, voteId: result.vote.id, outcome: result.outcome, role: caller.role });
  return Response.json({ vote: result.vote }, { status: result.outcome === "created" ? 201 : 200 });
}
