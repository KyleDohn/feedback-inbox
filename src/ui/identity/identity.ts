"use client";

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

export function getRole(): Role {
  const r = get(ROLE_KEY);
  return r === "customer" || r === "sales" ? r : "pm";
}

export function getPersonEmail(): string {
  return get(EMAIL_KEY) ?? "";
}

export function useRole(): [Role, (r: Role) => void] {
  const role = useSyncExternalStore(subscribe, getRole, () => "pm" as Role);
  return [role, useCallback((r: Role) => write(ROLE_KEY, r), [])];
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
