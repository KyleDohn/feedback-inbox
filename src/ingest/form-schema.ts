import { z } from "zod";
import type { FormInput } from "./ingest-form";

/** The wire format of POST /api/inbound/form. */
export const formRequestSchema = z.object({
  name: z.string().trim().min(1, "Please enter your name.").max(200, "Names are limited to 200 characters."),
  email: z.email("Please enter a valid email address.").max(320, "Email addresses are limited to 320 characters."),
  company: z.string().trim().max(200, "Company names are limited to 200 characters.").optional(),
  body: z
    .string()
    .trim()
    .min(1, "Please write your feedback.")
    .max(10_000, "Feedback is limited to 10,000 characters."),
  idempotency_key: z.uuid("Missing or invalid submission key. Reload the page and try again."),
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
