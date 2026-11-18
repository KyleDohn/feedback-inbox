/** Small helpers shared by the API routes. */

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

export const notFound = () => Response.json({ error: "not_found" }, { status: 404 });

export const validation = (fields: Record<string, string>) =>
  Response.json({ error: "validation", fields }, { status: 400 });

/** The request's JSON body as an object, or null when it isn't one. */
export async function jsonBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await req.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** A non-empty list of distinct UUIDs, or null. */
export function uuidList(v: unknown, max = 200): string[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > max || !v.every(isUuid)) return null;
  return [...new Set(v.map((id) => id.toLowerCase()))];
}
