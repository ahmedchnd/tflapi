/**
 * Low-level TfL Unified API client. Server-only.
 *
 * - Adds the app key (TFL_APP_KEY) as the `app_key` query parameter, as
 *   documented at https://api-portal.tfl.gov.uk/. The key never leaves the server.
 * - Applies a timeout to every request.
 * - Retries transient failures (network errors, timeouts, 429, 5xx) with
 *   exponential backoff and jitter.
 * - Logs request paths and outcomes only — never the key or query values
 *   that might contain a user's location.
 */
import "server-only";

export const TFL_BASE_URL = "https://api.tfl.gov.uk";

export type TflErrorCode = "TIMEOUT" | "RATE_LIMITED" | "UPSTREAM" | "NETWORK" | "NOT_FOUND" | "BAD_RESPONSE" | "INVALID_KEY";

export class TflError extends Error {
  constructor(
    public readonly code: TflErrorCode,
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "TflError";
  }
  get retryable(): boolean {
    return this.code === "TIMEOUT" || this.code === "NETWORK" || this.code === "RATE_LIMITED" || this.code === "UPSTREAM";
  }
}

export interface TflResponse {
  status: number;
  body: unknown;
}

export interface TflRequestOptions {
  timeoutMs?: number;
  retries?: number;
  /** HTTP statuses (besides 2xx) to return to the caller instead of throwing, e.g. 300 for disambiguation. */
  acceptStatuses?: number[];
  /** Injected for tests. */
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export function hasAppKey(): boolean {
  return Boolean(process.env.TFL_APP_KEY?.trim());
}

export function buildUrl(path: string, params: Record<string, string | undefined> = {}): URL {
  const url = new URL(path.startsWith("/") ? path : `/${path}`, TFL_BASE_URL);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") url.searchParams.set(k, v);
  const key = process.env.TFL_APP_KEY?.trim();
  if (key) url.searchParams.set("app_key", key);
  return url;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function log(level: "info" | "warn", message: string) {
  if (process.env.NODE_ENV === "test") return;
  console[level](`[tfl] ${message}`);
}

export async function tflRequest(
  path: string,
  params: Record<string, string | undefined> = {},
  opts: TflRequestOptions = {},
): Promise<TflResponse> {
  const { timeoutMs = 8000, retries = 2, acceptStatuses = [], fetchImpl = fetch, sleep = defaultSleep } = opts;
  const url = buildUrl(path, params);
  const safePath = url.pathname; // never log the query string (contains app_key / coordinates)
  let lastError: TflError | undefined;

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) {
      const retryAfterMs =
        lastError?.code === "RATE_LIMITED" ? 1000 : 0;
      const backoff = Math.max(retryAfterMs, 250 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 150);
      await sleep(backoff);
    }
    const started = Date.now();
    try {
      const res = await fetchImpl(url, {
        signal: AbortSignal.timeout(timeoutMs),
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      const ms = Date.now() - started;
      if (res.ok || acceptStatuses.includes(res.status)) {
        let body: unknown;
        try {
          body = await res.json();
        } catch {
          throw new TflError("BAD_RESPONSE", "TfL returned a response that isn't valid JSON", res.status);
        }
        log("info", `${safePath} ${res.status} ${ms}ms`);
        return { status: res.status, body };
      }
      log("warn", `${safePath} ${res.status} ${ms}ms (attempt ${attempt + 1})`);
      if (res.status === 404) throw new TflError("NOT_FOUND", "TfL couldn't find that resource", 404);
      if (res.status === 429 || res.status === 401 || res.status === 403) {
        // TfL answers an invalid key with 429 and the body "Invalid app_key is provided."
        const text = await res.text().catch(() => "");
        if (/invalid app_key|app_key/i.test(text) || res.status !== 429) {
          throw new TflError("INVALID_KEY", "TfL rejected the configured API key", res.status);
        }
        lastError = new TflError("RATE_LIMITED", "TfL's request limit was reached", 429);
        continue;
      }
      if (res.status >= 500) {
        lastError = new TflError("UPSTREAM", `TfL returned an error (${res.status})`, res.status);
        continue;
      }
      // Other 4xx: not retryable.
      throw new TflError("UPSTREAM", `TfL rejected the request (${res.status})`, res.status);
    } catch (err) {
      if (err instanceof TflError) {
        if (!err.retryable) throw err;
        lastError = err;
        continue;
      }
      const name = (err as Error)?.name;
      if (name === "TimeoutError" || name === "AbortError") {
        log("warn", `${safePath} timed out after ${timeoutMs}ms (attempt ${attempt + 1})`);
        lastError = new TflError("TIMEOUT", "TfL took too long to respond");
      } else {
        log("warn", `${safePath} network error (attempt ${attempt + 1})`);
        lastError = new TflError("NETWORK", "Couldn't reach TfL");
      }
    }
  }
  throw lastError ?? new TflError("NETWORK", "Couldn't reach TfL");
}
