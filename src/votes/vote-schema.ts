import { z } from "zod";
import type { VoteCustomer } from "./votes";

/** The wire format of POST /api/suggestions/:id/votes: `{orgId} | {email, name?}`, plus an optional note. */
const voteRequestSchema = z.object({
  orgId: z.uuid("Pick an organization from the list.").optional(),
  email: z.email("Please enter a valid email address.").max(320, "Email addresses are limited to 320 characters.").optional(),
  name: z.string().trim().max(200, "Names are limited to 200 characters.").optional(),
  note: z.string().trim().max(500, "Notes are limited to 500 characters.").optional(),
});

export type VoteParse =
  | { ok: true; customer: VoteCustomer; note?: string }
  | { ok: false; fields: Record<string, string> };

export function parseVoteRequest(raw: unknown): VoteParse {
  const parsed = voteRequestSchema.safeParse(raw ?? {});
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) fields[String(issue.path[0] ?? "customer")] ??= issue.message;
    return { ok: false, fields };
  }
  const { orgId, email, name, note } = parsed.data;
  if (!orgId === !email) return { ok: false, fields: { customer: "Pick an organization or enter an email, not both." } };
  const customer: VoteCustomer = orgId ? { orgId } : { email: email!, ...(name && { name }) };
  return { ok: true, customer, ...(note && { note }) };
}
