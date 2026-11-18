/**
 * Structured log lines. Fields are scalars only (IDs, statuses, timings, token counts, error
 * names and codes), so a whole object holding message text or model output can't be passed
 * by accident. Never put message or model text in a field (CLAUDE.md confidentiality rule).
 */
export type LogFields = Record<string, string | number | boolean | null | undefined>;

export function logInfo(event: string, fields: LogFields = {}): void {
  console.log(event, fields);
}

export function logError(event: string, fields: LogFields = {}): void {
  console.error(event, fields);
}

/** The safe parts of an error: its class name and, when it has one, its code. Never its message. */
export function errorFields(err: unknown): LogFields {
  if (!(err instanceof Error)) return { error: typeof err };
  const code = (err as { code?: unknown }).code;
  return { error: err.name, ...(typeof code === "string" ? { code } : {}) };
}
