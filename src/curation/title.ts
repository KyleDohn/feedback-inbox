/** A suggestion title, trimmed, 1–200 characters. Null when it doesn't fit. */
export function cleanTitle(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const title = v.trim();
  return title.length >= 1 && title.length <= 200 ? title : null;
}
