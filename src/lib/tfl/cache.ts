/**
 * In-memory TTL cache with request de-duplication and stale fallback.
 *
 * - Concurrent requests for the same key share one in-flight upstream call.
 * - Fresh entries are served until `ttlMs` expires.
 * - If a refresh fails, the last good value is served (flagged `stale`) for up
 *   to `staleMs`, so a brief TfL outage doesn't blank the app.
 *
 * This is per server instance. For multi-instance deployments swap the Map
 * for a shared store (e.g. Redis/Upstash) behind the same interface.
 */

interface Entry<T> {
  value: T;
  fetchedAt: number;
  expiresAt: number;
  staleUntil: number;
}

export interface CacheResult<T> {
  value: T;
  fetchedAt: Date;
  stale: boolean;
  fromCache: boolean;
}

export interface CacheOptions {
  ttlMs: number;
  staleMs?: number;
  now?: () => number;
}

export class TtlCache {
  private store = new Map<string, Entry<unknown>>();
  private inflight = new Map<string, Promise<unknown>>();

  constructor(private readonly maxEntries = 500) {}

  async get<T>(key: string, loader: () => Promise<T>, opts: CacheOptions): Promise<CacheResult<T>> {
    const now = opts.now ?? Date.now;
    const existing = this.store.get(key) as Entry<T> | undefined;
    if (existing && existing.expiresAt > now()) {
      return { value: existing.value, fetchedAt: new Date(existing.fetchedAt), stale: false, fromCache: true };
    }

    let pending = this.inflight.get(key) as Promise<T> | undefined;
    if (!pending) {
      pending = loader().finally(() => this.inflight.delete(key));
      this.inflight.set(key, pending);
    }

    try {
      const value = await pending;
      const t = now();
      // Another caller may already have stored this same value; that's fine.
      this.set(key, { value, fetchedAt: t, expiresAt: t + opts.ttlMs, staleUntil: t + opts.ttlMs + (opts.staleMs ?? 0) });
      const stored = this.store.get(key) as Entry<T>;
      return { value, fetchedAt: new Date(stored.fetchedAt), stale: false, fromCache: false };
    } catch (err) {
      if (existing && existing.staleUntil > now()) {
        return { value: existing.value, fetchedAt: new Date(existing.fetchedAt), stale: true, fromCache: true };
      }
      throw err;
    }
  }

  private set(key: string, entry: Entry<unknown>) {
    if (this.store.has(key)) this.store.delete(key);
    this.store.set(key, entry);
    while (this.store.size > this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest === undefined) break;
      this.store.delete(oldest);
    }
  }

  clear() {
    this.store.clear();
    this.inflight.clear();
  }
}

/** Cache lifetimes, chosen by how quickly each kind of TfL data changes. */
export const TTL = {
  lineStatus: { ttlMs: 60_000, staleMs: 30 * 60_000 },
  busStatus: { ttlMs: 120_000, staleMs: 30 * 60_000 },
  journey: { ttlMs: 120_000, staleMs: 10 * 60_000 },
  search: { ttlMs: 24 * 3600_000, staleMs: 7 * 24 * 3600_000 },
  stop: { ttlMs: 24 * 3600_000, staleMs: 7 * 24 * 3600_000 },
  arrivals: { ttlMs: 20_000, staleMs: 0 }, // stale predictions are worse than none
  nearby: { ttlMs: 10 * 60_000, staleMs: 60 * 60_000 },
  sequence: { ttlMs: 24 * 3600_000, staleMs: 7 * 24 * 3600_000 }, // route stop order rarely changes
  upcoming: { ttlMs: 30 * 60_000, staleMs: 6 * 3600_000 }, // planned works are published days ahead
} as const;

declare global {
  var __ltcCache: TtlCache | undefined;
}

/** Shared cache that survives Next.js dev hot reloads. */
export const cache: TtlCache = (globalThis.__ltcCache ??= new TtlCache());
