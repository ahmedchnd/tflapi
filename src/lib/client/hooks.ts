"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ApiErrorCode, ApiMeta } from "@/lib/domain/types";
import { journeys, sortJourneys } from "@/lib/storage/journeys";
import type { Store } from "@/lib/storage/store";

export interface ClientError {
  code: ApiErrorCode | "OFFLINE" | "CLIENT";
  message: string;
}

export interface ApiState<T> {
  data: T | undefined;
  meta: ApiMeta | undefined;
  error: ClientError | null;
  loading: boolean;
  refreshing: boolean;
  refresh: () => void;
}

/** Short-lived in-memory memo so navigating back shows the last data instantly. */
const memo = new Map<string, { data: unknown; meta: ApiMeta }>();

export async function apiGet<T>(url: string, signal?: AbortSignal): Promise<{ data: T; meta: ApiMeta }> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw { code: "OFFLINE", message: "You appear to be offline. Showing the last data loaded, if any." } satisfies ClientError;
  }
  let res: Response;
  try {
    res = await fetch(url, { signal, headers: { Accept: "application/json" } });
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw e;
    throw { code: "NETWORK", message: "Couldn't connect. Check your connection and try again." } satisfies ClientError;
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw { code: "BAD_RESPONSE", message: "The server returned an unexpected response." } satisfies ClientError;
  }
  if (!res.ok) {
    const err = (body as { error?: ClientError })?.error;
    throw (err ?? { code: "UPSTREAM", message: `Request failed (${res.status}).` }) as ClientError;
  }
  return body as { data: T; meta: ApiMeta };
}

export function useApi<T>(url: string | null, opts: { refreshIntervalMs?: number } = {}): ApiState<T> {
  const cached = url ? (memo.get(url) as { data: T; meta: ApiMeta } | undefined) : undefined;
  const [state, setState] = useState<{ url: string | null; data?: T; meta?: ApiMeta; error: ClientError | null; inFlight: boolean }>(
    { url, data: cached?.data, meta: cached?.meta, error: null, inFlight: Boolean(url) },
  );
  const [nonce, setNonce] = useState(0);

  // Reset when the URL changes (render-time state adjustment).
  if (state.url !== url) {
    setState({ url, data: cached?.data, meta: cached?.meta, error: null, inFlight: Boolean(url) });
  }

  useEffect(() => {
    if (!url) return;
    const ctrl = new AbortController();
    setState((s) => ({ ...s, inFlight: true }));
    apiGet<T>(url, ctrl.signal)
      .then((r) => {
        memo.set(url, r);
        setState({ url, data: r.data, meta: r.meta, error: null, inFlight: false });
      })
      .catch((e) => {
        if ((e as Error)?.name === "AbortError") return;
        const err: ClientError = e?.code ? e : { code: "CLIENT", message: "Something went wrong." };
        setState((s) => ({ ...s, error: err, inFlight: false }));
      });
    return () => ctrl.abort();
  }, [url, nonce]);

  useEffect(() => {
    if (!url || !opts.refreshIntervalMs) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") setNonce((n) => n + 1);
    }, opts.refreshIntervalMs);
    return () => clearInterval(id);
  }, [url, opts.refreshIntervalMs]);

  const refresh = useCallback(() => setNonce((n) => n + 1), []);
  return {
    data: state.data,
    meta: state.meta,
    error: state.error,
    loading: state.inFlight && state.data === undefined,
    refreshing: state.inFlight && state.data !== undefined,
    refresh,
  };
}

export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.getServerSnapshot);
}

/** True after hydration; device-local data is only meaningful on the client. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

export function useSavedJourneys() {
  const raw = useStore(journeys.store);
  return useMemo(() => sortJourneys(raw), [raw]);
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener("online", cb);
      window.addEventListener("offline", cb);
      return () => {
        window.removeEventListener("online", cb);
        window.removeEventListener("offline", cb);
      };
    },
    () => navigator.onLine,
    () => true,
  );
}

/** Re-render every `ms` so relative times ("2 min ago") stay accurate. */
export function useNow(ms = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  const ref = useRef<ReturnType<typeof setInterval>>(undefined);
  useEffect(() => {
    ref.current = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(ref.current);
  }, [ms]);
  return now;
}
