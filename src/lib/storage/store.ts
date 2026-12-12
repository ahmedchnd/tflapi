/**
 * Tiny versioned, validated, subscribable key-value store over localStorage.
 *
 * Saved journeys and preferences live on this device only (no account, no
 * sync). Repositories are written against `KeyValueBackend`, so a cloud
 * backend (e.g. Supabase with row-level security) can replace localStorage
 * later without changing UI code.
 */
import type { z } from "zod";

export interface KeyValueBackend {
  read(key: string): string | null;
  write(key: string, value: string): void;
  remove(key: string): void;
}

export const memoryBackend = (): KeyValueBackend => {
  const m = new Map<string, string>();
  return {
    read: (k) => m.get(k) ?? null,
    write: (k, v) => void m.set(k, v),
    remove: (k) => void m.delete(k),
  };
};

const localBackend: KeyValueBackend = {
  read: (k) => {
    try {
      return window.localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  write: (k, v) => {
    try {
      window.localStorage.setItem(k, v);
    } catch {
      /* storage full or blocked: keep in-memory state */
    }
  },
  remove: (k) => {
    try {
      window.localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};

export function defaultBackend(): KeyValueBackend {
  return typeof window === "undefined" ? memoryBackend() : localBackend;
}

export const STORAGE_PREFIX = "ltc:v1:";

export class Store<T> {
  private listeners = new Set<() => void>();
  private cached: T | undefined;
  private raw: string | null | undefined;

  constructor(
    private readonly key: string,
    private readonly schema: z.ZodType<T>,
    private readonly fallback: T,
    private readonly backend: () => KeyValueBackend = defaultBackend,
  ) {}

  get fullKey() {
    return STORAGE_PREFIX + this.key;
  }

  get = (): T => {
    const raw = this.backend().read(this.fullKey);
    if (raw === this.raw && this.cached !== undefined) return this.cached;
    this.raw = raw;
    if (raw == null) {
      this.cached = this.fallback;
      return this.cached;
    }
    try {
      const parsed = this.schema.safeParse(JSON.parse(raw));
      this.cached = parsed.success ? parsed.data : this.fallback;
    } catch {
      this.cached = this.fallback;
    }
    return this.cached;
  };

  getServerSnapshot = (): T => this.fallback;

  set(next: T | ((prev: T) => T)) {
    const value = typeof next === "function" ? (next as (p: T) => T)(this.get()) : next;
    const raw = JSON.stringify(value);
    this.backend().write(this.fullKey, raw);
    this.raw = raw;
    this.cached = value;
    this.emit();
  }

  clear() {
    this.backend().remove(this.fullKey);
    this.raw = undefined;
    this.cached = undefined;
    this.emit();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    const onStorage = (e: StorageEvent) => {
      if (e.key === this.fullKey) listener();
    };
    if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
    return () => {
      this.listeners.delete(listener);
      if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
    };
  };

  private emit() {
    for (const l of this.listeners) l();
  }
}
