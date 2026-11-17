/**
 * Simulated identity (D-005). The role switcher sends `x-role`, and the Customer role
 * also sends `x-person-email`. In production a bearer token's claims replace these
 * headers here, and nothing else changes.
 */
export const ROLES = ["pm", "sales", "customer"] as const;
export type Role = (typeof ROLES)[number];

export type Caller = { role: "pm" } | { role: "sales" } | { role: "customer"; email: string };

export function callerFrom(req: Request): Caller | null {
  const role = req.headers.get("x-role");
  if (role === "pm" || role === "sales") return { role };
  if (role === "customer") {
    const email = req.headers.get("x-person-email")?.trim().toLowerCase();
    return email ? { role, email } : null;
  }
  return null;
}

export function forbidden(): Response {
  return Response.json({ error: "forbidden" }, { status: 403 });
}

/** The caller, when their role is one of `allowed`. Otherwise null, and the route answers 403. */
export function requireRole<R extends Role>(
  req: Request,
  allowed: readonly R[],
): Extract<Caller, { role: R }> | null {
  const caller = callerFrom(req);
  if (!caller || !(allowed as readonly Role[]).includes(caller.role)) return null;
  return caller as Extract<Caller, { role: R }>;
}
