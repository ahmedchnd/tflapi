/**
 * Core domain models for London Travel Companion.
 *
 * These types are deliberately independent of TfL's raw response shapes:
 * the TfL service layer (src/lib/tfl) parses and normalises responses into
 * these models, and everything else in the app works with them.
 */

/** A location the user can travel from or to. */
export interface Location {
  /**
   * Value passed to the TfL Journey Planner `from`/`to` path segment:
   * an ICS code (e.g. "1000254"), "lat,lon", or a UK postcode.
   */
  plannerId: string;
  /** Human-readable name, e.g. "Waterloo". */
  name: string;
  kind: "stop" | "postcode" | "coordinates";
  /** StopPoint/hub id usable for arrivals (e.g. "HUBWAT", "940GZZLUWLO"). */
  stopId?: string;
  modes?: string[];
  zone?: string;
  /** For bus stops: the direction TfL says the stop serves. */
  towards?: string;
  /** Stop letter / indicator, e.g. "Stop F". */
  indicator?: string;
  lat?: number;
  lon?: number;
}

import type { SectionInfo } from "./sections";

/** Normalised severity bucket for a single TfL line status entry. */
export type StatusLevel = "good" | "info" | "minor" | "major" | "suspended" | "unknown";

/** One status entry for a line (a line can carry several at once). */
export interface LineStatusEntry {
  /** TfL statusSeverity number (meaning varies slightly by mode). */
  severity: number;
  /** TfL's own wording, e.g. "Severe Delays". Preserved verbatim. */
  description: string;
  level: StatusLevel;
  /** TfL-provided reason text, if any. */
  reason?: string;
  /** True when TfL's wording limits the issue to part of the line. */
  sectionLimited: boolean;
  /** Stop ids TfL lists as affected (often empty). */
  affectedStopIds: string[];
  validFrom?: string;
  validTo?: string;
  /** False only when TfL supplies validity periods and none is current. */
  isNow: boolean;
  /** TfL disruption category, e.g. "RealTime", "PlannedWork", "Information". */
  category?: string;
  /** Every validity period TfL gives (planned works can have several). */
  periods?: Array<{ from?: string; to?: string; isNow?: boolean }>;
  /** Stops inside the affected section, worked out from TfL's wording + route sequences. */
  section?: SectionInfo;
}

export interface LineStatus {
  lineId: string;
  lineName: string;
  modeName: string;
  statuses: LineStatusEntry[];
  /** Worst level across current status entries. */
  worstLevel: StatusLevel;
  /** When TfL last modified the line record, if supplied. */
  modified?: string;
}

/** A disruption the Journey Planner attached to a specific leg. */
export interface LegDisruption {
  category?: string;
  type?: string;
  description: string;
  summary?: string;
  lastUpdate?: string;
}

export interface RouteStop {
  id?: string;
  name: string;
}

export interface RouteLeg {
  mode: string;
  isWalking: boolean;
  /** Line ids TfL offers for this leg (a bus leg may list alternatives, e.g. "11" or "211"). */
  lineIds: string[];
  lineNames: string[];
  summary: string;
  detailed?: string;
  from: RouteStop;
  to: RouteStop;
  /** Stops served on this leg in order, including departure and arrival where known. */
  stops: RouteStop[];
  durationMinutes?: number;
  distanceMetres?: number;
  departureTime?: string;
  arrivalTime?: string;
  directions: string[];
  disruptions: LegDisruption[];
}

export interface RouteOption {
  /** Stable id derived from the option's legs and times. */
  id: string;
  durationMinutes?: number;
  startTime?: string;
  arrivalTime?: string;
  legs: RouteLeg[];
  lineIds: string[];
  modes: string[];
  /** Number of changes between non-walking legs. */
  changes: number;
  /** Sum of walking-leg durations, if TfL supplied them. */
  walkingMinutes?: number;
  /** Total pay-as-you-go fare in pence, if TfL supplied one. */
  farePence?: number;
}

/** Classification shown to users for a route or saved journey. */
export type JourneyImpact = "good" | "possible" | "minor" | "major" | "suspended" | "unknown";

/**
 * How sure we are that an issue touches this route.
 * - confirmed: TfL lists an affected stop that this route uses, or the leg is suspended outright.
 * - line-wide: TfL reports the status for the whole of a line this route uses.
 * - uncertain: an alert exists on a line or leg this route uses, but it may not cover the part used.
 */
export type MatchConfidence = "confirmed" | "line-wide" | "uncertain";

export interface MatchedIssue {
  /** Deterministic fingerprint of the underlying TfL status, used for dedupe. */
  key: string;
  lineId?: string;
  lineName: string;
  mode: string;
  statusDescription: string;
  level: StatusLevel;
  reason?: string;
  validFrom?: string;
  validTo?: string;
  confidence: MatchConfidence;
  impact: JourneyImpact;
  /** Plain-English explanation of why this issue was matched. */
  explanation: string;
  source: "line-status" | "journey-planner";
}

export interface RouteAssessment {
  impact: JourneyImpact;
  headline: string;
  explanation: string;
  issues: MatchedIssue[];
  /** Informational notes (e.g. step-free access info) that do not change the impact. */
  notes: string[];
  checkedLineIds: string[];
  /** Lines used by the route for which no status could be retrieved. */
  missingLineIds: string[];
}

/** Minimal persisted description of a route, enough to re-check status without the Journey Planner. */
export interface RouteSnapshot {
  summary: string;
  lineIds: string[];
  modes: string[];
  legs: Array<{
    mode: string;
    isWalking: boolean;
    lineIds: string[];
    lineNames: string[];
    stopIds: string[];
    summary: string;
    /** TfL's estimate when the route was saved (used for walking time before boarding). */
    durationMinutes?: number;
  }>;
}

/** When the user usually makes a journey, in London time. */
export interface JourneySchedule {
  /** ISO weekdays: 1 = Monday … 7 = Sunday. */
  days: number[];
  /** "HH:MM", 24-hour London time. */
  time: string;
}

export interface SavedJourney {
  id: string;
  name?: string;
  origin: Location;
  destination: Location;
  notes?: string;
  /** Preferred TfL modes for planning; empty means TfL defaults. */
  modes: string[];
  pinned: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
  /** The route option the user chose as their usual route, if a preview loaded. */
  usualRoute?: RouteSnapshot;
  /** Other options seen when the journey was saved/refreshed (max 3). */
  otherRoutes?: RouteSnapshot[];
  routeSnapshotAt?: string;
  schedule?: JourneySchedule;
}

export interface Arrival {
  id: string;
  lineId: string;
  lineName: string;
  modeName: string;
  destinationName?: string;
  towards?: string;
  platformName?: string;
  direction?: string;
  stationName?: string;
  stopId: string;
  timeToStationSeconds: number;
  expectedArrival?: string;
  currentLocation?: string;
  vehicleId?: string;
}

export interface StopSummary {
  id: string;
  name: string;
  stopType?: string;
  indicator?: string;
  towards?: string;
  modes: string[];
  lines: Array<{ id: string; name: string }>;
  lat?: number;
  lon?: number;
  distanceMetres?: number;
}

/** Envelope returned by this app's own API routes. */
export interface ApiMeta {
  fetchedAt: string;
  source: "tfl" | "demo";
  stale: boolean;
  warnings?: string[];
}

export interface ApiSuccess<T> {
  data: T;
  meta: ApiMeta;
}

export type ApiErrorCode =
  | "BAD_REQUEST"
  | "RATE_LIMITED"
  | "UPSTREAM_RATE_LIMITED"
  | "TIMEOUT"
  | "UPSTREAM"
  | "NETWORK"
  | "NOT_FOUND"
  | "BAD_RESPONSE"
  | "INVALID_LOCATION"
  | "DEMO_UNAVAILABLE"
  | "CONFIGURATION";

export interface ApiErrorBody {
  error: { code: ApiErrorCode; message: string };
}
