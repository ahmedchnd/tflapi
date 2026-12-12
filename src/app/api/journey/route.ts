import type { NextRequest } from "next/server";
import type { JourneyPlanData } from "@/lib/domain/api-types";
import { assessRoute, routeFromOption } from "@/lib/domain/matching";
import type { LineStatus, RouteAssessment } from "@/lib/domain/types";
import { filterModes, handler, ok, validPlannerLocation } from "@/lib/server/api";
import { getStatusByLineIds, planJourney, PLANNER_MODES, type JourneyPreference } from "@/lib/tfl/service";

export const dynamic = "force-dynamic";

const PREFS: JourneyPreference[] = ["LeastTime", "LeastInterchange", "LeastWalking"];

/**
 * GET /api/journey?from=1000254&to=1000077&modes=tube,bus&pref=LeastTime
 *
 * Plans a journey with the TfL Journey Planner, fetches live status for every
 * line the returned options use, and assesses each option. If the status
 * request fails, options are still returned and assessed as "unable to check".
 */
export const GET = handler(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const from = validPlannerLocation(sp.get("from"), "starting");
  const to = validPlannerLocation(sp.get("to"), "destination");
  const modes = filterModes(sp.get("modes"), PLANNER_MODES);
  const prefParam = sp.get("pref") as JourneyPreference | null;
  const preference = prefParam && PREFS.includes(prefParam) ? prefParam : undefined;

  const plan = await planJourney({ from, to, modes, preference });
  if (plan.data.kind === "ambiguous") {
    return ok<JourneyPlanData>({ ...plan, data: plan.data });
  }

  const options = plan.data.options;
  const lineIds = [...new Set(options.flatMap((o) => o.lineIds))];
  const warnings: string[] = [];
  let statuses: LineStatus[] | null = null;
  let statusFetchedAt: string | null = null;
  if (lineIds.length > 0) {
    try {
      const s = await getStatusByLineIds(lineIds);
      statuses = s.data;
      statusFetchedAt = s.fetchedAt.toISOString();
      if (s.stale) warnings.push("Line status is temporarily showing the last known data.");
    } catch {
      warnings.push("Live line status couldn't be loaded, so disruption checks are unavailable for now.");
    }
  } else {
    statuses = [];
    statusFetchedAt = new Date().toISOString();
  }

  const assessments: Record<string, RouteAssessment> = {};
  for (const o of options) assessments[o.id] = assessRoute(routeFromOption(o), statuses);

  return ok<JourneyPlanData>(
    {
      ...plan,
      data: { kind: "options", options, assessments, lineStatuses: statuses ?? [], statusFetchedAt },
    },
    warnings,
  );
}, 3);
