/**
 * In-app alert generation with deduplication.
 *
 * Each saved journey has a "fingerprint" of its current assessment (impact +
 * the set of matched issue keys). An alert is only raised when that
 * fingerprint changes, so an unchanged incident never produces repeat alerts.
 * This is a pure function so it can later run on a server/worker that sends
 * push notifications with exactly the same rules.
 */
import { fnv1a } from "./fingerprint";
import { IMPACT_LABEL, IMPACT_RANK } from "./status";
import type { JourneyImpact, RouteAssessment } from "./types";

export interface AlertPreferences {
  enabled: boolean;
  onAffected: boolean;
  onMajor: boolean;
  onImproved: boolean;
}

export const DEFAULT_ALERT_PREFERENCES: AlertPreferences = {
  enabled: true,
  onAffected: true,
  onMajor: true,
  onImproved: true,
};

export type AlertKind = "affected" | "major" | "improved";

export interface AppAlert {
  id: string;
  kind: AlertKind;
  journeyId: string;
  journeyName: string;
  title: string;
  body: string;
  impact: JourneyImpact;
  createdAt: string;
  read: boolean;
}

export interface JourneyWatchState {
  fingerprint: string;
  impact: JourneyImpact;
}

export type WatchState = Record<string, JourneyWatchState>;

export function assessmentFingerprint(a: RouteAssessment): string {
  const keys = a.issues.map((i) => `${i.key}:${i.impact}`).sort();
  return fnv1a(`${a.impact}|${keys.join(",")}`);
}

const AFFECTED: JourneyImpact[] = ["minor", "major", "suspended"];

export function deriveAlerts(
  previous: WatchState,
  current: Array<{ journeyId: string; journeyName: string; assessment: RouteAssessment }>,
  prefs: AlertPreferences,
  now: Date = new Date(),
): { alerts: AppAlert[]; next: WatchState } {
  const next: WatchState = { ...previous };
  const alerts: AppAlert[] = [];

  for (const { journeyId, journeyName, assessment } of current) {
    // "Unable to check" says nothing about the network; keep the previous state.
    if (assessment.impact === "unknown") continue;

    const fingerprint = assessmentFingerprint(assessment);
    const before = previous[journeyId];
    next[journeyId] = { fingerprint, impact: assessment.impact };

    // First observation establishes a baseline without alerting about old news...
    // ...unless the journey is already affected, which the user will want to know.
    if (before?.fingerprint === fingerprint) continue;
    if (!prefs.enabled) continue;

    const prevRank = before ? IMPACT_RANK[before.impact] : IMPACT_RANK.good;
    const nowRank = IMPACT_RANK[assessment.impact];
    const top = assessment.issues[0];
    const detail = top ? `${top.lineName}: ${top.statusDescription}.` : assessment.explanation;
    const base = {
      journeyId,
      journeyName,
      impact: assessment.impact,
      createdAt: now.toISOString(),
      read: false,
    };

    let kind: AlertKind | null = null;
    if (AFFECTED.includes(assessment.impact) && nowRank > prevRank) {
      kind = assessment.impact === "minor" ? "affected" : "major";
    } else if (AFFECTED.includes(assessment.impact) && nowRank === prevRank && before) {
      // Same severity but different incidents: treat as a fresh "affected" alert.
      kind = assessment.impact === "minor" ? "affected" : "major";
    } else if (before && nowRank < prevRank && AFFECTED.includes(before.impact)) {
      kind = "improved";
    }
    if (!kind) continue;
    if (kind === "affected" && !prefs.onAffected) continue;
    if (kind === "major" && !prefs.onMajor) continue;
    if (kind === "improved" && !prefs.onImproved) continue;

    const title =
      kind === "improved"
        ? `${journeyName}: status improved`
        : `${journeyName}: ${IMPACT_LABEL[assessment.impact].toLowerCase()}`;
    const body =
      kind === "improved"
        ? `Now: ${IMPACT_LABEL[assessment.impact]}. ${assessment.explanation}`
        : detail;
    alerts.push({ ...base, id: fnv1a(`${journeyId}|${fingerprint}|${kind}`), kind, title, body });
  }

  return { alerts, next };
}
