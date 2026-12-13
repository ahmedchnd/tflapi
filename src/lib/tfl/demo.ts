/**
 * Demo data, used only when DEMO_MODE=true.
 *
 * Fixtures are trimmed real TfL responses captured on 12 December 2026. They
 * are NOT live: every API response in demo mode carries meta.source = "demo"
 * and the UI shows a persistent "Demo data" banner. Demo data is never mixed
 * with live results.
 */
import type { Arrival, LineStatus, Location, StopSummary } from "@/lib/domain/types";
import { TflError } from "./client";
import arrivalsWaterloo from "./fixtures/arrivals-940GZZLUWLO.json";
import journeyBlackfriarsEuston from "./fixtures/journeys/1000023_1000077.json";
import journeyBrixtonEuston from "./fixtures/journeys/1000031_1000077.json";
import journeyWaterlooEuston from "./fixtures/journeys/1000254_1000077.json";
import searchFixture from "./fixtures/search.json";
import statusFixture from "./fixtures/status.json";
import stopWaterloo from "./fixtures/stop-HUBWAT.json";
import upcomingFixture from "./fixtures/upcoming.json";
import seqBakerloo from "./fixtures/sequences/bakerloo.json";
import seqCentral from "./fixtures/sequences/central.json";
import seqDistrict from "./fixtures/sequences/district.json";
import seqElizabeth from "./fixtures/sequences/elizabeth.json";
import seqNorthern from "./fixtures/sequences/northern.json";
import seqPiccadilly from "./fixtures/sequences/piccadilly.json";
import seqVictoria from "./fixtures/sequences/victoria.json";
import type { RouteSequence } from "@/lib/domain/sections";
import {
  parseArrivals,
  parseItinerary,
  parseLineStatuses,
  parseNearby,
  parseRouteSequence,
  parseStopDetail,
  parseStopSearch,
  type StopDetail,
} from "./parse";
import type { PlanResult } from "./service";

const allStatuses = (): LineStatus[] => parseLineStatuses(statusFixture);

export function statusByModes(modes: string[]): LineStatus[] {
  return allStatuses().filter((l) => modes.includes(l.modeName));
}

export function statusByLineIds(ids: string[]): LineStatus[] {
  return allStatuses().filter((l) => ids.includes(l.lineId));
}

export function search(query: string): Location[] {
  const q = query.toLowerCase().replace(/[^a-z0-9 ]/g, "");
  const all = parseStopSearch({ matches: searchFixture });
  return all.filter((l) => l.name.toLowerCase().replace(/[^a-z0-9 ]/g, "").includes(q)).slice(0, 12);
}

const JOURNEYS: Record<string, unknown> = {
  "1000254_1000077": journeyWaterlooEuston,
  "1000023_1000077": journeyBlackfriarsEuston,
  "1000031_1000077": journeyBrixtonEuston,
};

export function journey(from: string, to: string): PlanResult {
  const fixture = JOURNEYS[`${from}_${to}`];
  if (!fixture) {
    throw new TflError(
      "NOT_FOUND",
      "Demo mode only includes sample routes from Waterloo, Blackfriars or Brixton to Euston.",
    );
  }
  return { kind: "options", options: parseItinerary(fixture).options };
}

export function stopDetail(id: string): StopDetail {
  if (id === "HUBWAT") return parseStopDetail(stopWaterloo);
  if (id === "940GZZLUWLO") {
    const detail = parseStopDetail(stopWaterloo);
    const station = detail.arrivalStops.find((s) => s.id === id) ?? detail.stop;
    return { stop: station, arrivalStops: [station] };
  }
  throw new TflError("NOT_FOUND", "Demo mode only includes arrivals for Waterloo.");
}

export function arrivals(stopId: string): Arrival[] {
  return stopId === "940GZZLUWLO" ? parseArrivals(arrivalsWaterloo) : [];
}

function distance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function nearby(lat: number, lon: number, radius: number): StopSummary[] {
  const stops = parseStopSearch({ matches: searchFixture });
  return parseNearby({
    stopPoints: stops
      .filter((s) => s.lat != null && s.lon != null)
      .map((s) => ({
        naptanId: s.stopId,
        commonName: s.name,
        modes: s.modes,
        lat: s.lat,
        lon: s.lon,
        distance: Math.round(distance(lat, lon, s.lat as number, s.lon as number)),
      }))
      .filter((s) => s.distance <= Math.max(radius, 3000)),
  });
}

const SEQUENCES: Record<string, unknown> = {
  bakerloo: seqBakerloo,
  central: seqCentral,
  district: seqDistrict,
  elizabeth: seqElizabeth,
  northern: seqNorthern,
  piccadilly: seqPiccadilly,
  victoria: seqVictoria,
};

export function sequence(lineId: string): RouteSequence {
  const s = SEQUENCES[lineId];
  if (!s) throw new TflError("NOT_FOUND", "No demo route sequence for this line.");
  return parseRouteSequence(s);
}

/** Planned works recorded on 13 Dec 2026 for the following week. */
export function upcoming(ids: string[]): LineStatus[] {
  return parseLineStatuses(upcomingFixture).filter((l) => ids.includes(l.lineId));
}
