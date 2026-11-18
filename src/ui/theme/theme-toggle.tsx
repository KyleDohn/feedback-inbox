"use client";

import { useEffect, useSyncExternalStore } from "react";
import { cx } from "@/ui/components/cx";
import { THEME_KEY, parsePreference, resolveTheme, type ThemePreference } from "./theme";

const listeners = new Set<() => void>();
let memory: string | null = null;

function readStored(): string | null {
  try {
    return localStorage.getItem(THEME_KEY) ?? memory;
  } catch {
    return memory;
  }
}

function getPreference(): ThemePreference {
  return parsePreference(readStored());
}

const QUERY = "(prefers-color-scheme: dark)";

function apply(preference: ThemePreference) {
  document.documentElement.dataset.theme = resolveTheme(preference, matchMedia(QUERY).matches);
}

function setPreference(preference: ThemePreference) {
  memory = preference;
  try {
    localStorage.setItem(THEME_KEY, preference);
  } catch {
    // Storage can be blocked. The choice then lasts for this page only.
  }
  apply(preference);
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

/** System, Light or Dark. System follows the OS setting, live. */
export function ThemeToggle() {
  const preference = useSyncExternalStore(subscribe, getPreference, () => "system" as ThemePreference);

  useEffect(() => {
    if (preference !== "system") return;
    const media = matchMedia(QUERY);
    const onChange = () => apply("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [preference]);

  return (
    <div role="group" aria-label="Theme" className="flex overflow-hidden rounded-sm border border-rule-strong text-sm">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={preference === o.value}
          onClick={() => setPreference(o.value)}
          className={cx(
            "min-h-9 cursor-pointer border-0 px-2.5",
            preference === o.value ? "bg-ink text-paper" : "bg-transparent text-muted hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
