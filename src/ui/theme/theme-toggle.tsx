"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { Listbox, type ListboxOption } from "@/ui/components/listbox";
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

const ICON_PROPS = { "aria-hidden": true, width: 16, height: 16, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.5 } as const;

function SystemIcon() {
  return (
    <svg {...ICON_PROPS}>
      <rect x="1.75" y="2.5" width="12.5" height="8.5" rx="1" />
      <path d="M5.5 14h5M8 11v3" />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg {...ICON_PROPS}>
      <circle cx="8" cy="8" r="3" />
      <path d="M8 1v1.5M8 13.5V15M1 8h1.5M13.5 8H15M3 3l1 1M12 12l1 1M3 13l1-1M12 4l1-1" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M13.5 9.5A5.5 5.5 0 0 1 6.5 2.5a5.5 5.5 0 1 0 7 7Z" />
    </svg>
  );
}

const ICONS: Record<ThemePreference, ReactNode> = { system: <SystemIcon />, light: <SunIcon />, dark: <MoonIcon /> };

const OPTIONS: ListboxOption<ThemePreference>[] = [
  { value: "system", label: "System", icon: ICONS.system },
  { value: "light", label: "Light", icon: ICONS.light },
  { value: "dark", label: "Dark", icon: ICONS.dark },
];

/** An icon button showing the current mode; it opens a small System / Light / Dark menu. System follows the OS setting, live. */
export function ThemeToggle() {
  const preference = useSyncExternalStore(subscribe, getPreference, () => "system" as ThemePreference);

  useEffect(() => {
    if (preference !== "system") return;
    const media = matchMedia(QUERY);
    const onChange = () => apply("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [preference]);

  return <Listbox label="Theme" value={preference} options={OPTIONS} icon={ICONS[preference]} onChange={setPreference} />;
}
