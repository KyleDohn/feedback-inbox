"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { isLeaving } from "@/ui/identity/identity";

// fetch rejects with a TypeError when the server can't be reached.
const UNREACHABLE = "Can't reach the server. Trying again every few seconds, so what's shown may be out of date.";

function describe(err: unknown): string {
  return err instanceof TypeError ? UNREACHABLE : (err as Error).message;
}

// The last data each poll returned, by key, for this tab only. Returning to a page renders it at
// once while the poll refreshes it (stale-while-revalidate), so views don't flash "Loading".
const cache = new Map<string, unknown>();

/**
 * Calls `load` now and then every `intervalMs` (2s by default, D-024). `key` names the request and
 * everything it depends on (endpoint, role, sort, id): a new key starts a new poll, and the key's
 * cached data shows until the first answer arrives. While a role switch is leaving this page, ticks
 * are skipped, so the old page never asks as the new role (`apiFetch` reads the new one).
 */
export function usePoll<T>(key: string, load: () => Promise<T>, intervalMs = 2000): State<T> & { refresh: () => void } {
  const [state, setState] = useState<State<T> & { key: string }>(() => ({ key, data: cache.get(key) as T | undefined }));
  const tickRef = useRef<() => Promise<void>>(async () => {});
  // Polls now instead of waiting for the next tick, for example right after an action.
  const refresh = useCallback(() => void tickRef.current(), []);
  const path = usePathname();
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      // A switch can start between renders. Don't ask as the new role from the page being left.
      if (isLeaving(path)) return;
      try {
        const data = await load();
        cache.set(key, data);
        if (alive) setState({ key, data });
      } catch (err) {
        if (alive && !isLeaving(path))
          setState((s) => ({
            key,
            data: s.key === key ? s.data : (cache.get(key) as T | undefined),
            error: describe(err),
            forbidden: err instanceof ForbiddenError,
          }));
      }
    };
    tickRef.current = tick;
    tick();
    const id = setInterval(tick, intervalMs);
    return () => {
      alive = false;
      clearInterval(id);
    };
    // `load` is a new closure each render; `key` captures what it depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, intervalMs, path]);
  // Until the new key's first answer, show what's cached for it.
  return { ...(state.key === key ? state : { data: cache.get(key) as T | undefined }), refresh };
}

/** The current role isn't allowed to see this data. */
export class ForbiddenError extends Error {
  constructor() {
    super("This role can't see this page. Switch role under Viewing as.");
  }
}

type State<T> = { data?: T; error?: string; forbidden?: boolean };

export async function jsonOrThrow<T>(res: Response): Promise<T> {
  if (res.status === 403) throw new ForbiddenError();
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.json() as Promise<T>;
}
