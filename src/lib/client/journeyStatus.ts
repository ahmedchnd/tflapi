"use client";

import { useEffect, useMemo } from "react";
import { deriveAlerts } from "@/lib/domain/alerts";
import { assessRoute, routeFromSnapshot } from "@/lib/domain/matching";
import { upNextAt } from "@/lib/domain/schedule";
import { assessUpcoming, type UpcomingImpact } from "@/lib/domain/upcoming";
import type { LineStatus, RouteAssessment, SavedJourney } from "@/lib/domain/types";
import { journeyTitle } from "@/lib/storage/journeys";
import { alertState, MAX_ALERTS, settings } from "@/lib/storage/prefs";
import { useApi, useNow } from "./hooks";

export interface SavedJourneyStatus {
  assessment: RouteAssessment | null;
  /** True when one of the other routes seen at save time avoids every disrupted line. */
  alternativeMayExist: boolean;
  /** Planned works / announced events in the next 7 days that affect the usual route. */
  upcoming: UpcomingImpact[];
  /** Set when the journey's usual trip is within the next 90 minutes (or started <20 min ago). */
  upNextAt?: Date;
}

/**
 * Checks each saved journey's usual route against live line status.
 *
 * One /api/status request covers every saved journey (cached server-side for
 * 60 s), so opening the dashboard never calls the Journey Planner. Fresh route
 * options are only requested when the user opens a journey.
 */
export function useSavedJourneyStatuses(list: SavedJourney[]) {
  const lineIds = useMemo(() => {
    const ids = new Set<string>();
    for (const j of list) for (const id of j.usualRoute?.lineIds ?? []) ids.add(id);
    return [...ids].sort();
  }, [list]);

  const status = useApi<LineStatus[]>(lineIds.length ? `/api/status?lines=${lineIds.join(",")}` : null, {
    refreshIntervalMs: 120_000,
  });

  // Planned works change slowly; TfL publishes them days ahead.
  const upcoming = useApi<LineStatus[]>(lineIds.length ? `/api/status?lines=${lineIds.join(",")}&upcoming=7` : null, {
    refreshIntervalMs: 30 * 60_000,
  });
  const minute = Math.floor(useNow(60_000) / 60_000);

  const byJourney = useMemo(() => {
    const out: Record<string, SavedJourneyStatus> = {};
    const now = new Date(minute * 60_000);
    for (const j of list) {
      const base = { upNextAt: upNextAt(j.schedule, now), upcoming: [] as UpcomingImpact[] };
      if (!j.usualRoute) {
        out[j.id] = { ...base, assessment: null, alternativeMayExist: false };
        continue;
      }
      base.upcoming = assessUpcoming(routeFromSnapshot(j.usualRoute), upcoming.data, j.schedule, now);
      const statuses = status.data ?? (status.error ? null : undefined);
      if (statuses === undefined) {
        out[j.id] = { ...base, assessment: null, alternativeMayExist: false };
        continue;
      }
      const assessment = assessRoute(routeFromSnapshot(j.usualRoute), statuses);
      const disrupted = assessment.issues.filter((i) => i.impact !== "possible").map((i) => i.lineId);
      const alternativeMayExist =
        disrupted.length > 0 &&
        (j.otherRoutes ?? []).some((r) => r.lineIds.length > 0 && !r.lineIds.some((id) => disrupted.includes(id)));
      out[j.id] = { ...base, assessment, alternativeMayExist };
    }
    return out;
  }, [list, status.data, status.error, upcoming.data, minute]);

  // Raise in-app alerts when a journey's assessment changes (deduplicated by fingerprint).
  useEffect(() => {
    if (!status.data || status.meta?.stale) return;
    const current = list
      .filter((j) => byJourney[j.id]?.assessment)
      .map((j) => ({ journeyId: j.id, journeyName: journeyTitle(j), assessment: byJourney[j.id].assessment as RouteAssessment }));
    if (current.length === 0) return;
    const prev = alertState.get();
    const { alerts, next } = deriveAlerts(prev.watch, current, settings.get().alerts);
    const changed = alerts.length > 0 || JSON.stringify(next) !== JSON.stringify(prev.watch);
    if (!changed) return;
    alertState.set({
      watch: next,
      alerts: [...alerts, ...prev.alerts.filter((a) => !alerts.some((n) => n.id === a.id))].slice(0, MAX_ALERTS),
    });
  }, [byJourney, list, status.data, status.meta?.stale]);

  return { byJourney, status, upcoming, lineIdsChecked: lineIds };
}
