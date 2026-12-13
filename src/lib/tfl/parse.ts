/**
 * Translate validated TfL responses into domain models.
 * Every function tolerates missing/null fields and skips malformed items.
 */
import { fnv1a } from "@/lib/domain/fingerprint";
import { isSectionLimited, levelForDescription, worstLevel } from "@/lib/domain/status";
import type {
  Arrival,
  LegDisruption,
  LineStatus,
  LineStatusEntry,
  Location,
  RouteLeg,
  RouteOption,
  StopSummary,
} from "@/lib/domain/types";
import {
  DisambiguationResultSchema,
  ItineraryResultSchema,
  JourneySchema,
  LegSchema,
  LineSchema,
  LineStatusEntrySchema,
  MatchedStopSchema,
  PredictionSchema,
  RouteSequenceSchema,
  SearchResponseSchema,
  StopPointSchema,
  StopPointsResponseSchema,
  type RawStopPoint,
} from "./schemas";
import { z } from "zod";
import type { RouteSequence } from "@/lib/domain/sections";

export class ParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ParseError";
  }
}

function each<T>(items: unknown[] | null | undefined, schema: z.ZodType<T>): T[] {
  const out: T[] = [];
  for (const item of items ?? []) {
    const r = schema.safeParse(item);
    if (r.success) out.push(r.data);
  }
  return out;
}

function clean(text: string | null | undefined): string | undefined {
  const t = text?.replace(/\s+/g, " ").trim();
  return t ? t : undefined;
}

// ---------------------------------------------------------------- Line status

export function parseLineStatuses(json: unknown): LineStatus[] {
  if (!Array.isArray(json)) throw new ParseError("Expected an array of lines");
  return each(json, LineSchema).map((line) => {
    const statuses: LineStatusEntry[] = each(line.lineStatuses, LineStatusEntrySchema).map((s) => {
      const description = clean(s.statusSeverityDescription) ?? "Unknown";
      const reason = clean(s.reason) ?? clean(s.disruption?.description);
      const periods = s.validityPeriods ?? [];
      const current = periods.find((p) => p.isNow) ?? periods[0];
      return {
        severity: s.statusSeverity ?? -1,
        description,
        level: levelForDescription(description),
        reason,
        sectionLimited: isSectionLimited(description, reason),
        affectedStopIds: (s.disruption?.affectedStops ?? [])
          .map((a) => a.naptanId ?? a.id)
          .filter((x): x is string => Boolean(x)),
        validFrom: current?.fromDate ?? undefined,
        validTo: current?.toDate ?? undefined,
        isNow: periods.length === 0 ? true : periods.some((p) => p.isNow !== false),
        category: s.disruption?.category ?? undefined,
        periods: periods.map((p) => ({ from: p.fromDate ?? undefined, to: p.toDate ?? undefined, isNow: p.isNow ?? undefined })),
      };
    });
    // TfL sometimes repeats the same status text; keep one of each.
    const unique = statuses.filter(
      (s, i) => statuses.findIndex((o) => o.description === s.description && o.reason === s.reason) === i,
    );
    return {
      lineId: line.id,
      lineName: clean(line.name) ?? line.id,
      modeName: line.modeName ?? "unknown",
      statuses: unique,
      worstLevel: worstLevel(unique),
      modified: line.modified ?? undefined,
    };
  });
}

// ---------------------------------------------------------------- Search

export function parseStopSearch(json: unknown): Location[] {
  const r = SearchResponseSchema.safeParse(json);
  if (!r.success) throw new ParseError("Unexpected StopPoint search response");
  return each(r.data.matches, MatchedStopSchema).map((m) => {
    const planner =
      m.icsId ?? (m.lat != null && m.lon != null ? `${m.lat},${m.lon}` : m.id);
    return {
      plannerId: planner,
      name: m.name.replace(/\s{2,}/g, " ").trim(),
      kind: "stop" as const,
      stopId: m.id,
      modes: m.modes ?? [],
      zone: m.zone ?? undefined,
      towards: m.towards ?? undefined,
      lat: m.lat ?? undefined,
      lon: m.lon ?? undefined,
    };
  });
}

// ---------------------------------------------------------------- Journey planner

function parseLeg(raw: z.infer<typeof LegSchema>): RouteLeg {
  const mode = raw.mode.id;
  const isWalking = mode === "walking";
  const lineIds: string[] = [];
  const lineNames: string[] = [];
  const directions: string[] = [];
  for (const ro of raw.routeOptions ?? []) {
    const id = ro.lineIdentifier?.id;
    if (!isWalking && id && !lineIds.includes(id)) {
      lineIds.push(id);
      lineNames.push(clean(ro.lineIdentifier?.name) ?? clean(ro.name) ?? id);
    }
    for (const d of ro.directions ?? []) {
      const dd = clean(d);
      if (dd && !directions.includes(dd)) directions.push(dd);
    }
  }
  const from = {
    id: raw.departurePoint?.naptanId ?? undefined,
    name: clean(raw.departurePoint?.commonName) ?? "Start",
  };
  const to = {
    id: raw.arrivalPoint?.naptanId ?? undefined,
    name: clean(raw.arrivalPoint?.commonName) ?? "End",
  };
  const pathStops = (raw.path?.stopPoints ?? [])
    .map((s) => ({ id: s.id ?? undefined, name: clean(s.name) ?? "" }))
    .filter((s) => s.name || s.id);
  const stops = [from, ...pathStops.filter((s) => s.id !== from.id), ];
  if (!stops.some((s) => s.id && s.id === to.id)) stops.push(to);

  const disruptions: LegDisruption[] = (raw.disruptions ?? [])
    .map((d) => ({
      category: d.category ?? undefined,
      type: d.type ?? undefined,
      description: clean(d.description) ?? "",
      summary: clean(d.summary),
      lastUpdate: d.lastUpdate ?? undefined,
    }))
    .filter((d) => d.description);

  return {
    mode,
    isWalking,
    lineIds,
    lineNames,
    summary: clean(raw.instruction?.summary) ?? (isWalking ? "Walk" : mode),
    detailed: clean(raw.instruction?.detailed),
    from,
    to,
    stops: isWalking ? [from, to] : stops,
    durationMinutes: raw.duration ?? undefined,
    distanceMetres: raw.distance ?? undefined,
    departureTime: raw.departureTime ?? undefined,
    arrivalTime: raw.arrivalTime ?? undefined,
    directions,
    disruptions,
  };
}

export function parseItinerary(json: unknown): { options: RouteOption[]; maxAgeMinutes?: number } {
  const r = ItineraryResultSchema.safeParse(json);
  if (!r.success) throw new ParseError("Unexpected Journey Planner response");
  const options: RouteOption[] = [];
  for (const j of each(r.data.journeys, JourneySchema)) {
    const legs = each(j.legs, LegSchema).map(parseLeg);
    if (legs.length === 0) continue;
    const transit = legs.filter((l) => !l.isWalking);
    const walking = legs.filter((l) => l.isWalking);
    const lineIds = [...new Set(transit.flatMap((l) => l.lineIds))];
    const modes = [...new Set(legs.map((l) => l.mode))];
    const walkingKnown = walking.every((l) => l.durationMinutes != null);
    const signature = legs.map((l) => `${l.mode}:${l.lineIds.join("/")}:${l.from.id ?? l.from.name}`).join(">");
    options.push({
      id: fnv1a(`${signature}|${j.startDateTime ?? ""}`),
      durationMinutes: j.duration ?? undefined,
      startTime: j.startDateTime ?? undefined,
      arrivalTime: j.arrivalDateTime ?? undefined,
      legs,
      lineIds,
      modes,
      changes: Math.max(0, transit.length - 1),
      walkingMinutes: walkingKnown ? walking.reduce((s, l) => s + (l.durationMinutes ?? 0), 0) : undefined,
      farePence: j.fare?.totalCost ?? undefined,
    });
  }
  return { options, maxAgeMinutes: r.data.recommendedMaxAgeMinutes ?? undefined };
}

export interface DisambiguationChoice {
  location: Location;
  matchQuality?: number;
}

export function parseDisambiguation(json: unknown): {
  from: DisambiguationChoice[] | null;
  to: DisambiguationChoice[] | null;
} {
  const r = DisambiguationResultSchema.safeParse(json);
  if (!r.success) throw new ParseError("Unexpected disambiguation response");
  const map = (d: z.infer<typeof DisambiguationResultSchema>["fromLocationDisambiguation"]) => {
    if (!d || d.matchStatus === "identified") return null;
    return (d.disambiguationOptions ?? []).slice(0, 10).map((o) => ({
      matchQuality: o.matchQuality ?? undefined,
      location: {
        plannerId: o.parameterValue,
        name: clean(o.place?.commonName) ?? o.parameterValue,
        kind: "coordinates" as const,
        lat: o.place?.lat ?? undefined,
        lon: o.place?.lon ?? undefined,
      },
    }));
  };
  return { from: map(r.data.fromLocationDisambiguation), to: map(r.data.toLocationDisambiguation) };
}

// ---------------------------------------------------------------- Arrivals & stops

export function parseArrivals(json: unknown): Arrival[] {
  if (!Array.isArray(json)) throw new ParseError("Expected an array of predictions");
  return each(json, PredictionSchema)
    .filter((p) => p.timeToStation != null && p.lineId)
    .map((p) => ({
      id: p.id,
      lineId: p.lineId as string,
      lineName: clean(p.lineName) ?? (p.lineId as string),
      modeName: p.modeName ?? "unknown",
      destinationName: clean(p.destinationName),
      towards: clean(p.towards),
      platformName: clean(p.platformName),
      direction: clean(p.direction),
      stationName: clean(p.stationName),
      stopId: p.naptanId ?? "",
      timeToStationSeconds: p.timeToStation as number,
      expectedArrival: p.expectedArrival ?? undefined,
      currentLocation: clean(p.currentLocation),
      vehicleId: clean(p.vehicleId),
    }))
    .sort((a, b) => a.timeToStationSeconds - b.timeToStationSeconds);
}

function toStopSummary(s: RawStopPoint): StopSummary | null {
  const id = s.naptanId ?? s.id;
  if (!id) return null;
  const towards = s.additionalProperties?.find((p) => p.key === "Towards")?.value ?? undefined;
  return {
    id,
    name: clean(s.commonName) ?? id,
    stopType: s.stopType ?? undefined,
    indicator: clean(s.indicator),
    towards: clean(towards),
    modes: s.modes ?? [],
    lines: (s.lines ?? [])
      .filter((l) => l.id)
      .map((l) => ({ id: l.id as string, name: clean(l.name) ?? (l.id as string) })),
    lat: s.lat ?? undefined,
    lon: s.lon ?? undefined,
    distanceMetres: s.distance ?? undefined,
  };
}

/** Stop types that carry live predictions. Hubs and clusters don't; their children do. */
const ARRIVAL_STOP_TYPES = new Set([
  "NaptanMetroStation",
  "NaptanRailStation",
  "NaptanPublicBusCoachTram",
  "NaptanFerryPort",
  "NaptanBusCoachStation",
]);

export interface StopDetail {
  stop: StopSummary;
  /** Child stops that can return arrivals (e.g. the Tube station and bus stops within a hub). */
  arrivalStops: StopSummary[];
}

export function parseStopDetail(json: unknown): StopDetail {
  const r = StopPointSchema.safeParse(json);
  if (!r.success) throw new ParseError("Unexpected StopPoint response");
  const stop = toStopSummary(r.data);
  if (!stop) throw new ParseError("StopPoint has no id");

  const found: StopSummary[] = [];
  const walk = (node: RawStopPoint, depth: number) => {
    const summary = toStopSummary(node);
    if (summary && node.stopType && ARRIVAL_STOP_TYPES.has(node.stopType) && !found.some((f) => f.id === summary.id)) {
      found.push(summary);
      return; // platforms below a station don't need separate requests
    }
    if (depth < 3) for (const c of node.children ?? []) walk(c, depth + 1);
  };
  walk(r.data, 0);
  // TfL rail/tram/river stations first, then bus stops, then National Rail-only
  // stations (TfL rarely has predictions for those).
  const rank = (s: StopSummary) =>
    s.modes.some((m) => ["tube", "dlr", "overground", "elizabeth-line", "tram", "river-bus", "cable-car"].includes(m))
      ? 0
      : s.modes.includes("bus")
        ? 1
        : 2;
  found.sort((a, b) => rank(a) - rank(b));
  return { stop, arrivalStops: found };
}

export function parseNearby(json: unknown): StopSummary[] {
  const r = StopPointsResponseSchema.safeParse(json);
  if (!r.success) throw new ParseError("Unexpected nearby StopPoint response");
  return each(r.data.stopPoints, StopPointSchema)
    .map(toStopSummary)
    .filter((s): s is StopSummary => s !== null)
    .sort((a, b) => (a.distanceMetres ?? 0) - (b.distanceMetres ?? 0));
}

// ---------------------------------------------------------------- Route sequences

/**
 * Accepts TfL's RouteSequence response, or the trimmed fixture shape
 * ({ lineId, stations: [{id,name,parentId}], orderedLineRoutes }).
 */
export function parseRouteSequence(json: unknown): RouteSequence {
  const fixture = json as { lineId?: string; stations?: Array<{ id: string; name: string; parentId?: string | null }>; orderedLineRoutes?: Array<{ name: string; naptanIds: string[] }> };
  if (fixture?.stations?.[0] && "parentId" in fixture.stations[0] && fixture.orderedLineRoutes) {
    return { lineId: fixture.lineId ?? "", stations: fixture.stations, routes: fixture.orderedLineRoutes };
  }
  const r = RouteSequenceSchema.safeParse(json);
  if (!r.success) throw new ParseError("Unexpected route sequence response");
  const stations = new Map<string, { id: string; name: string; parentId?: string | null }>();
  for (const seq of r.data.stopPointSequences ?? []) {
    for (const p of seq.stopPoint ?? []) {
      if (!stations.has(p.id)) {
        stations.set(p.id, { id: p.id, name: clean(p.name) ?? p.id, parentId: p.topMostParentId && p.topMostParentId !== p.id ? p.topMostParentId : null });
      }
    }
  }
  return {
    lineId: r.data.lineId,
    stations: [...stations.values()],
    routes: (r.data.orderedLineRoutes ?? [])
      .filter((o) => o.naptanIds?.length)
      .map((o) => ({ name: clean(o.name)?.replace(/&harr;/g, "↔") ?? "", naptanIds: o.naptanIds as string[] })),
  };
}
