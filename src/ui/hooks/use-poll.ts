"use client";

import { useEffect, useState } from "react";

type State<T> = { data?: T; error?: string };

/** Calls `load` now and then every `intervalMs` (2s by default, D-024). */
export function usePoll<T>(load: () => Promise<T>, deps: unknown[], intervalMs = 2000): State<T> {
  const [state, setState] = useState<State<T>>({});
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const data = await load();
        if (alive) setState({ data });
      } catch (err) {
        if (alive) setState((s) => ({ ...s, error: (err as Error).message }));
      }
    };
    tick();
    const id = setInterval(tick, intervalMs);
    return () => {
      alive = false;
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

export async function jsonOrThrow<T>(res: Response): Promise<T> {
  if (res.status === 403) throw new Error("This role can't see this page. Switch role above.");
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.json() as Promise<T>;
}
