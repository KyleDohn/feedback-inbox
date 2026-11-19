import { forbidden, requireRole } from "@/access/role";
import { isUuid, notFound } from "@/api/http";
import { getDb } from "@/db/client";
import { removeVote } from "@/votes/votes";

export const dynamic = "force-dynamic";

/** Sales and the PM: removes a vote. 204 every time, so a repeat is a no-op. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const caller = requireRole(req, ["sales", "pm"]);
  if (!caller) return forbidden();
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  await removeVote(getDb(), id);
  console.log("[votes] remove", { voteId: id, role: caller.role });
  return new Response(null, { status: 204 });
}
