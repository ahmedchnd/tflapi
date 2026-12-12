/**
 * Shared helpers for this app's own /api routes: rate limiting, input
 * validation, consistent success/error envelopes, and cache headers.
 */
import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { ApiErrorBody, ApiErrorCode, ApiSuccess } from "@/lib/domain/types";
import { TflError } from "@/lib/tfl/client";
import type { ServiceResult } from "@/lib/tfl/service";

// ------------------------------------------------------------------ Rate limiting

interface Bucket {
  tokens: number;
  updatedAt: number;
}

declare global {
  var __ltcBuckets: Map<string, Bucket> | undefined;
}
const buckets: Map<string, Bucket> = (globalThis.__ltcBuckets ??= new Map());

function limitPerMinute(): number {
  const n = Number(process.env.API_RATE_LIMIT_PER_MINUTE);
  return Number.isFinite(n) && n > 0 ? n : 120;
}

/** Token bucket per client IP. In-memory: per instance (documented in README). */
export function checkRateLimit(clientId: string, cost = 1, now = Date.now()): { ok: boolean; retryAfterS: number } {
  const capacity = limitPerMinute();
  const refillPerMs = capacity / 60_000;
  const b = buckets.get(clientId) ?? { tokens: capacity, updatedAt: now };
  b.tokens = Math.min(capacity, b.tokens + (now - b.updatedAt) * refillPerMs);
  b.updatedAt = now;
  if (b.tokens < cost) {
    buckets.set(clientId, b);
    return { ok: false, retryAfterS: Math.ceil((cost - b.tokens) / refillPerMs / 1000) };
  }
  b.tokens -= cost;
  buckets.set(clientId, b);
  if (buckets.size > 10_000) {
    // Drop the oldest entries to bound memory.
    for (const key of [...buckets.keys()].slice(0, 1000)) buckets.delete(key);
  }
  return { ok: true, retryAfterS: 0 };
}

function clientId(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || req.headers.get("x-real-ip") || "local";
}

// ------------------------------------------------------------------ Responses

export class BadRequest extends Error {
  constructor(
    message: string,
    public readonly code: ApiErrorCode = "BAD_REQUEST",
  ) {
    super(message);
  }
}

export function errorResponse(code: ApiErrorCode, message: string, status: number, headers?: HeadersInit) {
  const body: ApiErrorBody = { error: { code, message } };
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

export function ok<T>(result: ServiceResult<T> | { data: T; fetchedAt: Date; stale: boolean; source: "tfl" | "demo" }, warnings?: string[]) {
  const body: ApiSuccess<T> = {
    data: result.data,
    meta: {
      fetchedAt: result.fetchedAt.toISOString(),
      source: result.source,
      stale: result.stale,
      ...(warnings && warnings.length ? { warnings } : {}),
    },
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}

function fromError(err: unknown) {
  if (err instanceof BadRequest) return errorResponse(err.code, err.message, err.code === "INVALID_LOCATION" ? 422 : 400);
  if (err instanceof TflError) {
    switch (err.code) {
      case "TIMEOUT":
        return errorResponse("TIMEOUT", "TfL is taking too long to respond. Please try again.", 504);
      case "RATE_LIMITED":
        return errorResponse(
          "UPSTREAM_RATE_LIMITED",
          "TfL's request limit has been reached. Please try again in a minute.",
          503,
          { "Retry-After": "60" },
        );
      case "NOT_FOUND":
        return errorResponse(process.env.DEMO_MODE === "true" ? "DEMO_UNAVAILABLE" : "NOT_FOUND", err.message, 404);
      case "INVALID_KEY":
        console.error("[api] TfL rejected TFL_APP_KEY; check the server configuration");
        return errorResponse(
          "CONFIGURATION",
          "This app's TfL API key isn't valid, so live data can't be loaded. The site owner needs to update TFL_APP_KEY.",
          503,
        );
      case "BAD_RESPONSE":
        return errorResponse("BAD_RESPONSE", "TfL returned data in an unexpected format.", 502);
      case "NETWORK":
        return errorResponse("NETWORK", "Couldn't reach TfL. Please check back shortly.", 502);
      default:
        return errorResponse("UPSTREAM", err.message || "TfL returned an error.", 502);
    }
  }
  console.error("[api] unexpected error", err instanceof Error ? err.message : "unknown");
  return errorResponse("UPSTREAM", "Something went wrong while loading travel data.", 500);
}

/** Wrap a route handler with rate limiting and error mapping. */
export function handler(fn: (req: NextRequest) => Promise<Response>, cost = 1) {
  return async (req: NextRequest): Promise<Response> => {
    const limit = checkRateLimit(clientId(req), cost);
    if (!limit.ok) {
      return errorResponse("RATE_LIMITED", "Too many requests. Please slow down and try again shortly.", 429, {
        "Retry-After": String(limit.retryAfterS),
      });
    }
    try {
      return await fn(req);
    } catch (err) {
      return fromError(err);
    }
  };
}

// ------------------------------------------------------------------ Validation

/** TfL ids: letters, digits, dashes, underscores, dots, commas (for lists). */
export function validId(value: string | null, label: string, max = 64): string {
  const v = (value ?? "").trim();
  if (!v || v.length > max || !/^[A-Za-z0-9_.\-]+$/.test(v)) throw new BadRequest(`Invalid ${label}.`);
  return v;
}

export function validIdList(value: string | null, label: string, maxItems = 40): string[] {
  const items = (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (items.length === 0 || items.length > maxItems) throw new BadRequest(`Invalid ${label}.`);
  return items.map((i) => validId(i, label));
}

/** Journey Planner location: ICS code, "lat,lon", postcode or a NaPTAN id. */
export function validPlannerLocation(value: string | null, label: string): string {
  const v = (value ?? "").trim();
  if (!v) throw new BadRequest(`Choose a ${label} location.`, "INVALID_LOCATION");
  const isCoords = /^-?\d{1,2}\.\d+,-?\d{1,3}\.\d+$/.test(v);
  const isCode = /^[A-Za-z0-9]{3,16}$/.test(v);
  if (!isCoords && !isCode) throw new BadRequest(`The ${label} location isn't valid. Please choose it from the suggestions.`, "INVALID_LOCATION");
  if (isCoords) {
    const [lat, lon] = v.split(",").map(Number);
    if (lat < 51.2 || lat > 51.8 || lon < -0.6 || lon > 0.4) {
      throw new BadRequest(`The ${label} location is outside the area TfL's planner covers.`, "INVALID_LOCATION");
    }
  }
  return v;
}

export function filterModes(value: string | null, allowed: readonly string[]): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((m) => m.trim())
    .filter((m) => allowed.includes(m));
}
