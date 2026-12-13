/**
 * Planned works and announced events (e.g. strikes) in the coming days that
 * would affect a saved route, and whether they overlap the user's usual trips.
 */
import { normaliseText } from "./fingerprint";
import { assessRoute, type MatchableRoute } from "./matching";
import { occurrences } from "./schedule";
import { IMPACT_RANK } from "./status";
import type { JourneySchedule, LineStatus, MatchedIssue } from "./types";

export interface UpcomingImpact {
  key: string;
  issue: MatchedIssue;
  /** Names of every line this same notice applies to on the route (e.g. a strike on two lines). */
  lineNames: string[];
  periods: Array<{ from?: string; to?: string }>;
  /** Usual trip times (ISO) that fall inside a period. Empty if no schedule or none overlap. */
  affectedTrips: string[];
  /** First period start, for sorting. */
  startsAt?: string;
}

export function assessUpcoming(
  route: MatchableRoute,
  upcoming: LineStatus[] | null | undefined,
  schedule?: JourneySchedule,
  now: Date = new Date(),
): UpcomingImpact[] {
  if (!upcoming?.length) return [];
  const byReason = new Map<string, UpcomingImpact>();

  for (const line of upcoming) {
    for (const entry of line.statuses) {
      // Only things that aren't happening now; current issues are covered by live status.
      if (entry.isNow || entry.level === "good") continue;
      const single: LineStatus = { ...line, statuses: [{ ...entry, isNow: true }], worstLevel: entry.level };
      const a = assessRoute(route, [single]);
      const issue = a.issues.find((i) => i.source === "line-status");
      if (!issue) continue;

      const periods = (entry.periods ?? [])
        .filter((p) => !p.to || new Date(p.to) > now)
        .map((p) => ({ from: p.from, to: p.to }));
      if (periods.length === 0 && entry.periods?.length) continue; // all in the past

      const trips = schedule
        ? periods.flatMap((p) =>
            p.from && p.to ? occurrences(schedule, new Date(p.from), new Date(p.to)).map((d) => d.toISOString()) : [],
          )
        : [];

      const key = normaliseText(entry.reason ?? entry.description);
      const existing = byReason.get(key);
      if (existing) {
        if (!existing.lineNames.includes(issue.lineName)) existing.lineNames.push(issue.lineName);
        if (IMPACT_RANK[issue.impact] > IMPACT_RANK[existing.issue.impact]) existing.issue = issue;
        for (const t of trips) if (!existing.affectedTrips.includes(t)) existing.affectedTrips.push(t);
        continue;
      }
      byReason.set(key, {
        key: issue.key,
        issue,
        lineNames: [issue.lineName],
        periods,
        affectedTrips: [...new Set(trips)].sort(),
        startsAt: periods.map((p) => p.from).filter(Boolean).sort()[0],
      });
    }
  }

  return [...byReason.values()].sort(
    (a, b) =>
      Number(b.affectedTrips.length > 0) - Number(a.affectedTrips.length > 0) ||
      (a.startsAt ?? "").localeCompare(b.startsAt ?? ""),
  );
}
