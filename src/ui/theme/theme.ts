export type ThemePreference = "system" | "light" | "dark";
export type Theme = "light" | "dark";

export const THEME_KEY = "inbox.theme";

export function parsePreference(value: string | null): ThemePreference {
  return value === "light" || value === "dark" ? value : "system";
}

export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): Theme {
  if (preference === "system") return systemPrefersDark ? "dark" : "light";
  return preference;
}

/**
 * Sets `data-theme` on the root from the stored choice. It runs as an inline script in `<head>`
 * before the page paints, so it must be self-contained: no references outside its own body.
 */
export function applyStoredTheme(
  read: () => string | null,
  systemDark: () => boolean,
  root: { dataset: Record<string, string | undefined> },
): void {
  let stored: string | null = null;
  try {
    stored = read();
  } catch {
    // Storage can be blocked. Fall back to the system setting.
  }
  const explicit = stored === "light" || stored === "dark" ? stored : null;
  root.dataset.theme = explicit ?? (systemDark() ? "dark" : "light");
}

/** The inline script for `<head>`. */
export const themeScript = `(${applyStoredTheme.toString()})(function(){return localStorage.getItem(${JSON.stringify(
  THEME_KEY,
)})},function(){return matchMedia("(prefers-color-scheme: dark)").matches},document.documentElement)`;
