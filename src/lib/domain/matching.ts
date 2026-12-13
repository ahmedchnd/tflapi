/**
 * Disruption matching: compares the services a route uses with current TfL
 * line status data and produces a transparent, explainable classification.
 *
 * Principles (from the product brief):
 *  - A route is only ever affected by lines it actually uses.
 *  - "No disruption found" is never presented as a guarantee.
 *  - When TfL's data can't confirm that an alert touches the part of the line
 *    a route uses, we say so ("possible impact") instead of assuming.
 *  - API failures produce "unable to check", never "good service".
 */
import { issueFingerprint } from "./fingerprint";
import { IMPACT_LABEL, impactForLevel, IMPACT_RANK, lineLabel, worseImpact } from "./status";
import type {
  JourneyImpact,
  LegDisruption,
  LineStatus,
  MatchedIssue,
  RouteAssessment,
  RouteOption,
  RouteSnapshot,
} from "./types";

/** The minimum a route needs for matching; both live options and saved snapshots fit. */
export interface MatchableRoute {
  legs: Array<{
    mode: string;
    isWalking: boolean;
    lineIds: string[];
    lineNames: string[];
    stopIds: string[];
    disruptions?: LegDisruption[];
  }>;
}

export function routeFromOption(option: RouteOption): MatchableRoute {
  return {
    legs: option.legs.map((leg) => ({
      mode: leg.mode,
      isWalking: leg.isWalking,
      lineIds: leg.lineIds,
      lineNames: leg.lineNames,
      stopIds: leg.stops.map((s) => s.id).filter((id): id is string => Boolean(id)),
      disruptions: leg.disruptions,
    })),
  };
}

export function routeFromSnapshot(snapshot: RouteSnapshot): MatchableRoute {
  return { legs: snapshot.legs.map((l) => ({ ...l, disruptions: [] })) };
}

/** Line ids used by a route (non-walking legs only), de-duplicated, in order. */
export function lineIdsForRoute(route: MatchableRoute): string[] {
  const ids: string[] = [];
  for (const leg of route.legs) {
    if (leg.isWalking) continue;
    for (const id of leg.lineIds) if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

/**
 * Some TfL stop ids are hierarchical: a leg may record "940GZZLUOXC" while a
 * disruption lists a platform-level id "9400ZZLUOXC1". Compare on the shared
 * station code so those still match, without matching unrelated stops.
 */
function stopKey(id: string): string {
  const m = /^9400?(ZZ[A-Z0-9]{5})/i.exec(id) ?? /^940G(ZZ[A-Z0-9]{5})/i.exec(id);
  return (m ? m[1] : id).toUpperCase();
}

const LEG_DISRUPTION_CATEGORIES_THAT_MAY_IMPACT = new Set(["realtime", "plannedwork"]);

export function assessRoute(
  route: MatchableRoute,
  statuses: LineStatus[] | null,
): RouteAssessment {
  const usedLineIds = lineIdsForRoute(route);
  const statusById = new Map((statuses ?? []).map((s) => [s.lineId, s]));
  const issues: MatchedIssue[] = [];
  const notes: string[] = [];
  const missingLineIds: string[] = [];
  const seenKeys = new Set<string>();

  if (usedLineIds.length === 0) {
    const walkingOnly = route.legs.length > 0 && route.legs.every((l) => l.isWalking);
    return {
      impact: walkingOnly ? "good" : "unknown",
      headline: walkingOnly ? "Walking route" : IMPACT_LABEL.unknown,
      explanation: walkingOnly
        ? "This route is on foot only, so no service status applies."
        : "No lines could be identified for this route, so its status can't be checked.",
      issues,
      notes,
      checkedLineIds: [],
      missingLineIds: [],
    };
  }

  for (const leg of route.legs) {
    if (leg.isWalking) continue;
    const legStopKeys = new Set(leg.stopIds.map(stopKey));

    // Which of this leg's line options are currently disrupted?
    const disruptedOnLeg = leg.lineIds.filter((id) => {
      const s = statusById.get(id);
      return s && s.statuses.some((e) => e.isNow && e.level !== "good");
    });
    const legHasUndisruptedAlternative =
      leg.lineIds.length > 1 &&
      leg.lineIds.some((id) => statusById.has(id) && !disruptedOnLeg.includes(id));

    leg.lineIds.forEach((lineId, idx) => {
      const status = statusById.get(lineId);
      if (!status) {
        if (statuses !== null && !missingLineIds.includes(lineId)) missingLineIds.push(lineId);
        return;
      }
      for (const entry of status.statuses) {
        if (!entry.isNow || entry.level === "good") continue;
        const key = issueFingerprint([lineId, entry.description, entry.reason]);
        if (seenKeys.has(key)) continue;

        const lineName = status.lineName || leg.lineNames[idx] || lineId;
        const named = lineLabel(lineName, status.modeName || leg.mode);
        const levelImpact = impactForLevel(entry.level);
        let confidence: MatchedIssue["confidence"];
        let impact: JourneyImpact;
        let explanation: string;

        const affectedKeys = entry.affectedStopIds.map(stopKey);
        const touchesRouteStops = affectedKeys.some((k) => legStopKeys.has(k));

        // Section-aware matching (see sections.ts). Only trusted when the leg's
        // full stop list is known; otherwise fall through to the cautious rules.
        const section = entry.section;
        const legEnds = [leg.stopIds[0], leg.stopIds[leg.stopIds.length - 1]].filter(Boolean).map(stopKey);
        const closedHere = (section?.closedStopIds ?? []).map(stopKey).filter((k) => legEnds.includes(k));
        const knowsPath = leg.stopIds.length >= 3;
        const sectionKeys =
          section?.resolved && section.stopIds.length > 0 && knowsPath ? new Set(section.stopIds.map(stopKey)) : null;
        const inSection = sectionKeys ? [...legStopKeys].filter((k) => sectionKeys.has(k)).length : 0;

        if (closedHere.length > 0 && section) {
          confidence = "confirmed";
          impact = worseImpact(levelImpact, "major");
          const names = section.closedNames.join(", ");
          explanation = `TfL says ${names} ${section.closedNames.length === 1 ? "is" : "are"} closed, and this route gets on or off the ${named} there.`;
        } else if (sectionKeys && inSection === 0) {
          const note = `${entry.description} on the ${named} ${section!.text}. That's not the part of the line this route uses.`;
          if (!notes.includes(note)) notes.push(note);
          continue;
        } else if (sectionKeys && inSection === 1) {
          confidence = "uncertain";
          impact = "possible";
          explanation = `TfL reports "${entry.description}" on the ${named} ${section!.text}. This route only touches the edge of that section, so it may not be affected.`;
        } else if (sectionKeys) {
          confidence = "confirmed";
          impact = entry.level === "info" ? "possible" : levelImpact;
          explanation = `TfL reports "${entry.description}" on the ${named} ${section!.text}, and this route travels through that section.`;
        } else if (entry.level === "info") {
          confidence = "uncertain";
          impact = "possible";
          explanation = `TfL reports "${entry.description}" on the ${named}, which this route uses. It may not affect your trip.`;
        } else if (touchesRouteStops) {
          confidence = "confirmed";
          impact = levelImpact;
          explanation = `TfL lists stops used by this route as affected on the ${named}.`;
        } else if (entry.sectionLimited) {
          confidence = "uncertain";
          impact = "possible";
          explanation =
            affectedKeys.length > 0
              ? `TfL reports "${entry.description}" on part of the ${named}. The stops it lists are not on this route, but the affected section may still be.`
              : `TfL reports "${entry.description}" on part of the ${named}. The available data doesn't confirm whether the section this route uses is affected.`;
        } else {
          confidence = "line-wide";
          impact = levelImpact;
          explanation = `TfL reports "${entry.description}" for the ${named}, which this route uses.`;
        }

        if (legHasUndisruptedAlternative && impact !== "possible") {
          // e.g. bus leg "11 or 211" where only one route is disrupted.
          confidence = "uncertain";
          impact = "possible";
          explanation += " This leg can also be made on another service without a reported problem.";
        }

        seenKeys.add(key);
        issues.push({
          key,
          lineId,
          lineName,
          mode: status.modeName || leg.mode,
          statusDescription: entry.description,
          level: entry.level,
          reason: entry.reason,
          validFrom: entry.validFrom,
          validTo: entry.validTo,
          confidence,
          impact,
          explanation,
          source: "line-status",
        });
      }
    });

    // Disruptions the Journey Planner attached to this leg.
    for (const d of leg.disruptions ?? []) {
      const category = (d.category ?? "").toLowerCase();
      if (!LEG_DISRUPTION_CATEGORIES_THAT_MAY_IMPACT.has(category)) {
        const note = d.description.trim();
        if (note && !notes.includes(note)) notes.push(note);
        continue;
      }
      // Line-level alerts duplicate what line status already tells us.
      if ((d.type ?? "").toLowerCase() === "lineinfo" && leg.lineIds.some((id) => statusById.has(id))) {
        continue;
      }
      const key = issueFingerprint(["leg", d.type, d.description]);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      issues.push({
        key,
        lineId: leg.lineIds[0],
        lineName: leg.lineNames[0] ?? leg.mode,
        mode: leg.mode,
        statusDescription:
          (d.type ?? "").toLowerCase() === "stopinfo"
            ? "Station notice"
            : d.category === "PlannedWork"
              ? "Planned work"
              : "Reported issue",
        level: "info",
        reason: d.description,
        confidence: "uncertain",
        impact: "possible",
        explanation:
          "The TfL Journey Planner attached this notice to a leg of this route. Its effect on journey times isn't stated.",
        source: "journey-planner",
      });
    }
  }

  const checkedLineIds = usedLineIds.filter((id) => statusById.has(id));
  let impact: JourneyImpact = "good";
  for (const issue of issues) impact = worseImpact(impact, issue.impact);

  const unableToCheckAll = statuses === null || checkedLineIds.length === 0;
  if (issues.length === 0 && (unableToCheckAll || missingLineIds.length > 0)) {
    impact = "unknown";
  }
  // Without any line status, a leg notice alone can't tell us the route is fine or only "possibly" hit.
  if (unableToCheckAll && IMPACT_RANK[impact] <= IMPACT_RANK.possible) {
    impact = "unknown";
  }

  issues.sort((a, b) => IMPACT_RANK[b.impact] - IMPACT_RANK[a.impact]);

  return {
    impact,
    headline: IMPACT_LABEL[impact],
    explanation: explain(impact, issues, missingLineIds, unableToCheckAll, statusById),
    issues,
    notes,
    checkedLineIds,
    missingLineIds: statuses === null ? usedLineIds : missingLineIds,
  };
}

function explain(
  impact: JourneyImpact,
  issues: MatchedIssue[],
  missing: string[],
  unableToCheckAll: boolean,
  _statusById: Map<string, LineStatus>,
): string {
  if (impact === "unknown") {
    return unableToCheckAll
      ? "Live status couldn't be retrieved for the lines on this route."
      : `Status couldn't be retrieved for ${missing.join(", ")}. No disruption was found on the other lines.`;
  }
  if (impact === "good") {
    const partial = missing.length > 0 ? ` Status for ${missing.join(", ")} couldn't be checked.` : "";
    return `No reported disruption found on the lines this route uses.${partial}`;
  }
  const top = issues[0];
  const others = issues.length - 1;
  const lineName = lineLabel(top.lineName, top.mode);
  const what =
    top.source === "journey-planner"
      ? `${top.statusDescription} on the ${lineName} part of this route; it may not affect your journey time`
      : top.confidence === "uncertain"
        ? `${top.statusDescription} reported on the ${lineName}; it may not affect the part this route uses`
        : `${top.statusDescription} on the ${lineName}`;
  return others > 0 ? `${what}, plus ${others} other alert${others > 1 ? "s" : ""}.` : `${what}.`;
}

/** Line ids whose issues make an option worse than "possible". */
export function disruptedLineIds(assessment: RouteAssessment): string[] {
  return [
    ...new Set(
      assessment.issues
        .filter((i) => i.lineId && IMPACT_RANK[i.impact] > IMPACT_RANK.possible)
        .map((i) => i.lineId as string),
    ),
  ];
}
