"use client";

import { useEffect, useState } from "react";

// fetch rejects with a TypeError when the server can't be reached.
const UNREACHABLE = "Can't reach the server. Trying again every few seconds, so what's shown may be out of date.";

function describe(err: unknown): string {
  return err instanceof TypeError ? UNREACHABLE : (err as Error).message;
}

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
        if (alive) setState((s) => ({ ...s, error: describe(err), forbidden: err instanceof ForbiddenError }));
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
