import type { JourneyImpact, LineStatusEntry, StatusLevel } from "./types";

/**
 * Map TfL's statusSeverityDescription to a normalised level.
 *
 * We key on TfL's description rather than the numeric severity because the
 * numeric scale differs between modes (see /Line/Meta/Severity), whereas the
 * descriptions are shared. Unknown descriptions map to "unknown" rather than
 * being guessed.
 */
const LEVEL_BY_DESCRIPTION: Record<string, StatusLevel> = {
  "good service": "good",
  "no issues": "good",
  information: "info",
  "special service": "info",
  "no step free access": "info",
  "exit only": "info",
  "minor delays": "minor",
  "reduced service": "minor",
  "bus service": "minor",
  "change of frequency": "minor",
  diverted: "minor",
  "issues reported": "minor",
  "severe delays": "major",
  "part closure": "major",
  "part suspended": "major",
  "part closed": "major",
  suspended: "suspended",
  closed: "suspended",
  "planned closure": "suspended",
  "not running": "suspended",
  "service closed": "suspended",
  "no service": "suspended",
};

const PARTIAL_DESCRIPTIONS = new Set(["part closure", "part suspended", "part closed"]);

export function levelForDescription(description: string | null | undefined): StatusLevel {
  if (!description) return "unknown";
  return LEVEL_BY_DESCRIPTION[description.trim().toLowerCase()] ?? "unknown";
}

/**
 * True when TfL's own wording restricts the issue to part of the line,
 * e.g. "Part Suspended" or a reason like "Severe delays between A and B".
 */
export function isSectionLimited(description: string | undefined, reason: string | undefined): boolean {
  if (description && PARTIAL_DESCRIPTIONS.has(description.trim().toLowerCase())) return true;
  if (!reason) return false;
  // "due to ... at Whitechapel" describes a cause, not the affected section, so only
  // phrases that clearly bound the affected section are treated as partial.
  return /\bbetween\b|\bno service (?:from|to|at)\b|\bnot stopping at\b|\bnot serving\b/i.test(reason);
}

export const LEVEL_RANK: Record<StatusLevel, number> = {
  good: 0,
  info: 1,
  unknown: 1,
  minor: 2,
  major: 3,
  suspended: 4,
};

export function worstLevel(entries: Pick<LineStatusEntry, "level" | "isNow">[]): StatusLevel {
  const current = entries.filter((e) => e.isNow);
  if (current.length === 0) return entries.length === 0 ? "unknown" : "good";
  return current.reduce<StatusLevel>(
    (worst, e) => (LEVEL_RANK[e.level] > LEVEL_RANK[worst] ? e.level : worst),
    "good",
  );
}

export const IMPACT_RANK: Record<JourneyImpact, number> = {
  good: 0,
  unknown: 1,
  possible: 2,
  minor: 3,
  major: 4,
  suspended: 5,
};

export function worseImpact(a: JourneyImpact, b: JourneyImpact): JourneyImpact {
  return IMPACT_RANK[b] > IMPACT_RANK[a] ? b : a;
}

export const IMPACT_LABEL: Record<JourneyImpact, string> = {
  good: "No reported disruption",
  possible: "Possible impact",
  minor: "Minor disruption",
  major: "Major disruption",
  suspended: "Suspended or unavailable",
  unknown: "Unable to check",
};

export const LEVEL_LABEL: Record<StatusLevel, string> = {
  good: "Good service",
  info: "Information",
  minor: "Minor disruption",
  major: "Major disruption",
  suspended: "Suspended or closed",
  unknown: "Status unknown",
};

/** Impact a status level would have on a route that definitely uses the affected section. */
export function impactForLevel(level: StatusLevel): JourneyImpact {
  switch (level) {
    case "good":
      return "good";
    case "info":
      return "possible";
    case "minor":
      return "minor";
    case "major":
      return "major";
    case "suspended":
      return "suspended";
    default:
      return "unknown";
  }
}

/** Human-friendly name for a TfL mode id. */
export function modeLabel(mode: string): string {
  const labels: Record<string, string> = {
    tube: "Underground",
    overground: "Overground",
    "elizabeth-line": "Elizabeth line",
    dlr: "DLR",
    tram: "Trams",
    bus: "Buses",
    "river-bus": "River",
    "cable-car": "Cable car",
    "national-rail": "National Rail",
    walking: "Walk",
    "replacement-bus": "Replacement bus",
    coach: "Coach",
    cycle: "Cycle",
    "cycle-hire": "Cycle hire",
  };
  return labels[mode] ?? mode.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

/** "District" → "District line", "73" → "bus 73", "DLR" → "DLR". Used in sentences. */
export function lineLabel(name: string, mode?: string): string {
  if (mode === "bus" || mode === "replacement-bus") return /^bus\b/i.test(name) ? name : `bus ${name}`;
  if (/\b(line|DLR|Tram|Cable Car|Railway|Express|Trains|Rail)\b/i.test(name)) return name;
  if (mode === "tube" || mode === "overground" || mode === "elizabeth-line") return `${name} line`;
  return name;
}
