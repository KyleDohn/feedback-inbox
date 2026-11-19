const TARGETS: Record<string, string> = { inbox: "inbox", dogfood: "inbox_dogfood" };

/**
 * The database `pnpm seed [inbox|dogfood]` resets, defaulting to the demo `inbox`.
 * The test and eval databases are never seeded, so anything else throws.
 */
export function seedTarget(arg: string | undefined): string {
  const db = TARGETS[arg ?? "inbox"];
  if (!db) throw new Error(`pnpm seed takes inbox or dogfood, not "${arg}"`);
  return db;
}
