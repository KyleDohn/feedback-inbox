"use client";

import { usePathname } from "next/navigation";
import { useCallback, useSyncExternalStore } from "react";
import type { Role } from "@/access/role";

// The simulated identity is sent as headers, and the API enforces it. Each tab keeps its own
// (sessionStorage), so a PM tab and a Customer tab can sit side by side in the demo. A new tab
// starts from the last identity chosen in any tab (localStorage) and pins it on first read.
const ROLE_KEY = "inbox.role";
const EMAIL_KEY = "inbox.personEmail";
const listeners = new Set<() => void>();

function read(key: string): string | null {
  try {
    const own = sessionStorage.getItem(key);
    if (own !== null) return own;
    const last = localStorage.getItem(key);
    if (last !== null) sessionStorage.setItem(key, last);
    return last;
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    sessionStorage.setItem(key, value);
    localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable (private mode). The value then lasts for this page only.
  }
  memory.set(key, value);
  listeners.forEach((l) => l());
}

const memory = new Map<string, string>();
const get = (key: string) => memory.get(key) ?? read(key);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// While a role switch navigates away, the page being left keeps rendering as the old role. As the
// new one, its endpoints would answer 403 and flash "This role can't see this page" (or swap its
// controls) before the new page loads.
let leavingPath: string | null = null;
let leavingRole: Role = "pm";

/** Switches role on the way from `fromPath` to another page, which keeps the old role until it unmounts. */
export function beginRoleSwitch(fromPath: string, role: Role) {
  leavingPath = fromPath;
  leavingRole = getRole();
  write(ROLE_KEY, role);
}

/** The navigation landed (or was abandoned), so every page polls normally again. */
export function endRoleSwitch() {
  leavingPath = null;
}

/** The page at `path` is being left after a role switch. */
export const isLeaving = (path: string) => leavingPath === path;

export function getRole(): Role {
  const r = get(ROLE_KEY);
  return r === "customer" || r === "sales" ? r : "pm";
}

export function getPersonEmail(): string {
  return get(EMAIL_KEY) ?? "";
}

/** The role chosen under Viewing as, even mid-switch. For the switcher itself. */
export function useSelectedRole(): [Role, (r: Role) => void] {
  const role = useSyncExternalStore(subscribe, getRole, () => "pm" as Role);
  return [role, useCallback((r: Role) => write(ROLE_KEY, r), [])];
}

/** The role this page renders and polls as. A page being left after a switch keeps the old one. */
export function useRole(): [Role, (r: Role) => void] {
  const [role, setRole] = useSelectedRole();
  return [isLeaving(usePathname()) ? leavingRole : role, setRole];
}

export function usePersonEmail(): [string, (e: string) => void] {
  const email = useSyncExternalStore(subscribe, getPersonEmail, () => "");
  return [email, useCallback((e: string) => write(EMAIL_KEY, e), [])];
}

/** fetch with the simulated identity headers attached. */
export function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const role = getRole();
  headers.set("x-role", role);
  if (role === "customer" && getPersonEmail()) headers.set("x-person-email", getPersonEmail());
  return fetch(path, { ...init, headers });
}
