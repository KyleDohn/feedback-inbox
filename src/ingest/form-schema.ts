import { z } from "zod";
import type { FormInput } from "./ingest-form";

/** The wire format of POST /api/inbound/form. */
export const formRequestSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.email().max(320),
  company: z.string().trim().max(200).optional(),
  body: z.string().trim().min(1).max(10_000),
  idempotency_key: z.uuid(),
});

export type ParseResult = { ok: true; input: FormInput } | { ok: false; fields: Record<string, string> };

export function parseFormRequest(raw: unknown): ParseResult {
  const parsed = formRequestSchema.safeParse(raw);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "_");
      fields[key] ??= issue.message;
    }
    return { ok: false, fields };
  }
  const { idempotency_key, company, ...rest } = parsed.data;
  return { ok: true, input: { ...rest, company: company || undefined, idempotencyKey: idempotency_key } };
}
