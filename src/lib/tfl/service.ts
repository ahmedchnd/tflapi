/**
 * High-level TfL service functions used by this app's API routes.
 * UI code never calls TfL directly; it calls /api/* which call these.
 *
 * Endpoints integrated (verified against https://api.tfl.gov.uk/swagger/docs/v1):
 *   GET /Line/Mode/{modes}/Status
 *   GET /Line/{ids}/Status
 *   GET /StopPoint/Search/{query}
 *   GET /Journey/JourneyResults/{from}/to/{to}
 *   GET /StopPoint/{id}
 *   GET /StopPoint/{id}/Arrivals
 *   GET /StopPoint?lat&lon&stopTypes&radius&modes
 *   GET /Line/{id}/Route/Sequence/outbound
 *   GET /Line/{ids}/Status/{startDate}/to/{endDate}
 */
import "server-only";
import { legDirection, resolveSection, type RouteSequence } from "@/lib/domain/sections";
import type { Arrival, LineStatus, Location, RouteOption, StopSummary } from "@/lib/domain/types";
import { cache, TTL } from "./cache";
import { tflRequest, TflError } from "./client";
import * as demo from "./demo";
import {
  parseArrivals,
  parseDisambiguation,
  parseItinerary,
  parseLineStatuses,
  parseNearby,
  parseRouteSequence,
  parseStopDetail,
  parseStopSearch,
  ParseError,
  type DisambiguationChoice,
  type StopDetail,
} from "./parse";

export interface ServiceResult<T> {
  data: T;
  fetchedAt: Date;
  stale: boolean;
  source: "tfl" | "demo";
}

export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === "true";
}

/** Modes the app exposes. National Rail status comes from TfL's own feed, at operator level. */
export const STATUS_MODES = [
  "tube",
  "overground",
  "elizabeth-line",
  "dlr",
  "tram",
  "bus",
  "river-bus",
  "cable-car",
  "national-rail",
] as const;

export const PLANNER_MODES = [
  "tube",
  "overground",
  "elizabeth-line",
  "dlr",
  "tram",
  "bus",
  "river-bus",
  "cable-car",
  "national-rail",
  "walking",
] as const;

async function load<T>(
  key: string,
  ttl: { ttlMs: number; staleMs: number },
  live: () => Promise<T>,
  demoLoader: () => T,
): Promise<ServiceResult<T>> {
  if (isDemoMode()) {
    return { data: demoLoader(), fetchedAt: new Date(), stale: false, source: "demo" };
  }
  const r = await cache.get(key, live, ttl);
  return { data: r.value, fetchedAt: r.fetchedAt, stale: r.stale, source: "tfl" };
}

function wrapParse<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof ParseError) throw new TflError("BAD_RESPONSE", e.message);
    throw e;
  }
}

// ------------------------------------------------------------------ Status

export async function getStatusByModes(modes: string[]): Promise<ServiceResult<LineStatus[]>> {
  const sorted = [...new Set(modes)].sort();
  const ttl = sorted.includes("bus") ? TTL.busStatus : TTL.lineStatus;
  return load(
    `status:modes:${sorted.join(",")}`,
    ttl,
    async () => {
      const res = await tflRequest(`/Line/Mode/${sorted.map(encodeURIComponent).join(",")}/Status`);
      return wrapParse(() => parseLineStatuses(res.body));
    },
    () => demo.statusByModes(sorted),
  );
}

export async function getStatusByLineIds(ids: string[]): Promise<ServiceResult<LineStatus[]>> {
  const sorted = [...new Set(ids)].sort();
  if (sorted.length === 0) return { data: [], fetchedAt: new Date(), stale: false, source: isDemoMode() ? "demo" : "tfl" };
  // Keep URLs a sensible length; most journeys use a handful of lines.
  const chunks: string[][] = [];
  for (let i = 0; i < sorted.length; i += 20) chunks.push(sorted.slice(i, i + 20));
  const results = await Promise.all(
    chunks.map((chunk) =>
      load(
        `status:lines:${chunk.join(",")}`,
        TTL.lineStatus,
        async () => {
          const res = await tflRequest(`/Line/${chunk.map(encodeURIComponent).join(",")}/Status`);
          return wrapParse(() => parseLineStatuses(res.body));
        },
        () => demo.statusByLineIds(chunk),
      ),
    ),
  );
  return {
    data: await enrichSections(results.flatMap((r) => r.data)),
    fetchedAt: new Date(Math.min(...results.map((r) => r.fetchedAt.getTime()))),
    stale: results.some((r) => r.stale),
    source: results[0].source,
  };
}

// ------------------------------------------------------------------ Sections & planned works

/** Modes whose disruption wording names stations on an ordered route. */
const SECTION_MODES = new Set(["tube", "overground", "elizabeth-line", "dlr", "tram"]);

export async function getRouteSequence(lineId: string): Promise<RouteSequence> {
  const r = await load(
    `sequence:${lineId}`,
    TTL.sequence,
    async () => {
      const res = await tflRequest(`/Line/${encodeURIComponent(lineId)}/Route/Sequence/outbound`, {}, { retries: 1 });
      return wrapParse(() => parseRouteSequence(res.body));
    },
    () => demo.sequence(lineId),
  );
  return r.data;
}

/**
 * Attach resolved sections (stops between "A and B", closed stations) to
 * status entries whose wording names them. Failures leave entries unchanged,
 * so matching falls back to the cautious "possible impact" rules.
 */
export async function enrichSections(lines: LineStatus[]): Promise<LineStatus[]> {
  const needs = (l: LineStatus) =>
    SECTION_MODES.has(l.modeName) &&
    l.statuses.some((e) => e.level !== "good" && e.reason && /\bbetween\b|\bclosed\b/i.test(e.reason));
  const ids = [...new Set(lines.filter(needs).map((l) => l.lineId))];
  if (ids.length === 0) return lines;
  const seqs = new Map<string, RouteSequence>();
  await Promise.all(
    ids.map(async (id) => {
      try {
        seqs.set(id, await getRouteSequence(id));
      } catch {
        /* leave unresolved */
      }
    }),
  );
  return lines.map((l) => {
    const seq = seqs.get(l.lineId);
    if (!seq) return l;
    return { ...l, statuses: l.statuses.map((e) => (e.level === "good" ? e : { ...e, section: resolveSection(e.reason, seq) })) };
  });
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Statuses for the next `days` days, including planned works and announced events. */
export async function getUpcomingByLineIds(ids: string[], days = 7): Promise<ServiceResult<LineStatus[]>> {
  const sorted = [...new Set(ids)].sort();
  const from = new Date();
  const to = new Date(from.getTime() + days * 86_400_000);
  const chunks: string[][] = [];
  for (let i = 0; i < sorted.length; i += 20) chunks.push(sorted.slice(i, i + 20));
  const results = await Promise.all(
    chunks.map((chunk) =>
      load(
        `upcoming:${chunk.join(",")}:${isoDate(from)}:${days}`,
        TTL.upcoming,
        async () => {
          const res = await tflRequest(
            `/Line/${chunk.map(encodeURIComponent).join(",")}/Status/${isoDate(from)}/to/${isoDate(to)}`,
          );
          return wrapParse(() => parseLineStatuses(res.body));
        },
        () => demo.upcoming(chunk),
      ),
    ),
  );
  return {
    data: await enrichSections(results.flatMap((r) => r.data)),
    fetchedAt: new Date(Math.min(...results.map((r) => r.fetchedAt.getTime()))),
    stale: results.some((r) => r.stale),
    source: results[0]?.source ?? "tfl",
  };
}

export async function getUpcomingByModes(modes: string[], days = 7): Promise<ServiceResult<LineStatus[]>> {
  const current = await getStatusByModes(modes);
  return getUpcomingByLineIds(current.data.map((l) => l.lineId), days);
}

// ------------------------------------------------------------------ Departures

export interface Departures {
  stopId: string;
  lineIds: string[];
  direction: "inbound" | "outbound" | null;
  /** True when arrivals were narrowed to the direction this journey travels. */
  directionFiltered: boolean;
  arrivals: Arrival[];
}

/**
 * Next departures from where a journey's first ride starts, on the lines it
 * uses, in the direction it travels (worked out from the route sequence).
 */
export async function getDepartures(
  stopId: string,
  lineIds: string[],
  opts: { nextStopId?: string; mode?: string } = {},
): Promise<ServiceResult<Departures>> {
  const arrivalsResult = await load(
    `arrivals:${stopId}`,
    TTL.arrivals,
    async () => {
      const res = await tflRequest(`/StopPoint/${encodeURIComponent(stopId)}/Arrivals`, {}, { retries: 1 });
      return wrapParse(() => parseArrivals(res.body));
    },
    () => demo.arrivals(stopId),
  );

  let direction: Departures["direction"] = null;
  if (opts.nextStopId && opts.mode && SECTION_MODES.has(opts.mode)) {
    for (const id of lineIds) {
      try {
        direction = legDirection(await getRouteSequence(id), stopId, opts.nextStopId);
      } catch {
        direction = null;
      }
      if (direction) break;
    }
  }
  const onLines = arrivalsResult.data.filter((a) => lineIds.includes(a.lineId));
  const filtered = direction ? onLines.filter((a) => !a.direction || a.direction === direction) : onLines;
  return {
    data: {
      stopId,
      lineIds,
      direction,
      directionFiltered: Boolean(direction) && onLines.some((a) => a.direction),
      arrivals: filtered.slice(0, 8),
    },
    fetchedAt: arrivalsResult.fetchedAt,
    stale: arrivalsResult.stale,
    source: arrivalsResult.source,
  };
}

// ------------------------------------------------------------------ Search

const POSTCODE = /^([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})$/i;

export function postcodeLocation(query: string): Location | null {
  const m = POSTCODE.exec(query.trim());
  if (!m) return null;
  const pc = `${m[1]} ${m[2]}`.toUpperCase();
  return { plannerId: pc.replace(" ", ""), name: pc, kind: "postcode" };
}

export async function searchLocations(query: string): Promise<ServiceResult<Location[]>> {
  const q = query.trim().toLowerCase();
  const postcode = postcodeLocation(q);
  const result = await load(
    `search:${q}`,
    TTL.search,
    async () => {
      const res = await tflRequest(`/StopPoint/Search/${encodeURIComponent(q)}`, { maxResults: "12" });
      return wrapParse(() => parseStopSearch(res.body));
    },
    () => demo.search(q),
  );
  return postcode ? { ...result, data: [postcode, ...result.data] } : result;
}

// ------------------------------------------------------------------ Journey planner

export type JourneyPreference = "LeastTime" | "LeastInterchange" | "LeastWalking";

export interface PlanRequest {
  from: string;
  to: string;
  modes?: string[];
  preference?: JourneyPreference;
  /** yyyyMMdd and HHmm in London time; omit to plan for now. */
  date?: string;
  time?: string;
}

export type PlanResult =
  | { kind: "options"; options: RouteOption[] }
  | { kind: "ambiguous"; from: DisambiguationChoice[] | null; to: DisambiguationChoice[] | null };

export async function planJourney(req: PlanRequest): Promise<ServiceResult<PlanResult>> {
  const modes = req.modes && req.modes.length > 0 ? [...new Set([...req.modes, "walking"])].sort() : undefined;
  const key = `journey:${req.from}|${req.to}|${modes?.join(",") ?? "*"}|${req.preference ?? ""}|${req.date ?? ""}${req.time ?? ""}`;
  return load<PlanResult>(
    key,
    TTL.journey,
    async () => {
      const res = await tflRequest(
        `/Journey/JourneyResults/${encodeURIComponent(req.from)}/to/${encodeURIComponent(req.to)}`,
        {
          mode: modes?.join(","),
          journeyPreference: req.preference,
          date: req.date,
          time: req.time,
          timeIs: req.date || req.time ? "Departing" : undefined,
        },
        { acceptStatuses: [300], timeoutMs: 12000 },
      );
      if (res.status === 300) {
        const d = wrapParse(() => parseDisambiguation(res.body));
        return { kind: "ambiguous", from: d.from, to: d.to };
      }
      const { options } = wrapParse(() => parseItinerary(res.body));
      return { kind: "options", options };
    },
    () => demo.journey(req.from, req.to),
  );
}

// ------------------------------------------------------------------ Stops & arrivals

export async function getStopDetail(id: string): Promise<ServiceResult<StopDetail>> {
  return load(
    `stop:${id}`,
    TTL.stop,
    async () => {
      const res = await tflRequest(`/StopPoint/${encodeURIComponent(id)}`);
      return wrapParse(() => parseStopDetail(res.body));
    },
    () => demo.stopDetail(id),
  );
}

export interface ArrivalsBoard {
  stop: StopSummary;
  /** Child stops queried for arrivals (capped). */
  queriedStops: StopSummary[];
  /** Child stops that weren't queried because of the cap. */
  omittedStops: StopSummary[];
  arrivals: Arrival[];
  /** Stops whose arrivals couldn't be loaded. */
  failedStopIds: string[];
}

const MAX_ARRIVAL_STOPS = 6;

export async function getArrivalsBoard(id: string, onlyStopId?: string): Promise<ServiceResult<ArrivalsBoard>> {
  const detail = await getStopDetail(id);
  const candidates = detail.data.arrivalStops.length > 0 ? detail.data.arrivalStops : [detail.data.stop];
  const selected = onlyStopId ? candidates.filter((s) => s.id === onlyStopId) : candidates.slice(0, MAX_ARRIVAL_STOPS);
  const omitted = onlyStopId ? candidates.filter((s) => s.id !== onlyStopId) : candidates.slice(MAX_ARRIVAL_STOPS);

  const settled = await Promise.allSettled(
    selected.map((s) =>
      load(
        `arrivals:${s.id}`,
        TTL.arrivals,
        async () => {
          const res = await tflRequest(`/StopPoint/${encodeURIComponent(s.id)}/Arrivals`, {}, { retries: 1 });
          return wrapParse(() => parseArrivals(res.body));
        },
        () => demo.arrivals(s.id),
      ),
    ),
  );
  const arrivals: Arrival[] = [];
  const failedStopIds: string[] = [];
  let oldest = Date.now();
  settled.forEach((r, i) => {
    if (r.status === "fulfilled") {
      arrivals.push(...r.value.data);
      oldest = Math.min(oldest, r.value.fetchedAt.getTime());
    } else failedStopIds.push(selected[i].id);
  });
  if (selected.length > 0 && failedStopIds.length === selected.length) {
    const reason = (settled[0] as PromiseRejectedResult).reason;
    throw reason instanceof TflError ? reason : new TflError("UPSTREAM", "Couldn't load arrivals");
  }
  arrivals.sort((a, b) => a.timeToStationSeconds - b.timeToStationSeconds);
  return {
    data: { stop: detail.data.stop, queriedStops: selected, omittedStops: omitted, arrivals, failedStopIds },
    fetchedAt: new Date(oldest),
    stale: false,
    source: detail.source,
  };
}

export async function getNearbyStops(lat: number, lon: number, radius: number): Promise<ServiceResult<StopSummary[]>> {
  // Round to ~100 m so nearby requests share cache entries and we never key on a precise location.
  const rLat = Math.round(lat * 1000) / 1000;
  const rLon = Math.round(lon * 1000) / 1000;
  return load(
    `nearby:${rLat},${rLon},${radius}`,
    TTL.nearby,
    async () => {
      const res = await tflRequest(`/StopPoint`, {
        lat: String(rLat),
        lon: String(rLon),
        radius: String(radius),
        stopTypes: "NaptanMetroStation,NaptanRailStation,NaptanPublicBusCoachTram,NaptanFerryPort",
        modes: "tube,overground,elizabeth-line,dlr,tram,bus,river-bus,cable-car,national-rail",
        returnLines: "true",
      });
      return wrapParse(() => parseNearby(res.body));
    },
    () => demo.nearby(rLat, rLon, radius),
  );
}
