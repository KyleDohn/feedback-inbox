import { forbidden, requireRole } from "@/access/role";
import { isUuid, jsonBody, notFound, validation } from "@/api/http";
import { mergeSuggestion } from "@/curation/curation";
import { getDb } from "@/db/client";

/**
 * PM only: `{into}` moves every request into that suggestion and deletes this one. A repeat after
 * the source is gone answers `200 {merged: false}`. A missing target is 404, and itself is 400.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (!requireRole(req, ["pm"])) return forbidden();
  const { id } = await params;
  if (!isUuid(id)) return notFound();
  const into = (await jsonBody(req))?.into;
  if (!isUuid(into)) return validation({ into: "a suggestion id" });

  const result = await mergeSuggestion(getDb(), id, into);
  console.log("[curation] merge", { suggestionId: id, into, outcome: result.outcome });
  switch (result.outcome) {
    case "merged":
      return Response.json({ merged: true, moved: result.moved });
    case "source_missing":
      return Response.json({ merged: false });
    case "target_missing":
      return notFound();
    case "same":
      return validation({ into: "can't merge a suggestion into itself" });
  }
}
