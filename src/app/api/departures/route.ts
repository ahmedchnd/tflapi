import type { NextRequest } from "next/server";
import { filterModes, handler, ok, validId, validIdList } from "@/lib/server/api";
import { getDepartures, PLANNER_MODES } from "@/lib/tfl/service";

export const dynamic = "force-dynamic";

/**
 * GET /api/departures?stop=940GZZLUBKF&lines=district,circle&next=940GZZLUTMP&mode=tube
 * Live departures from a journey's boarding stop, on its lines, in its direction.
 */
export const GET = handler(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const stop = validId(sp.get("stop"), "stop id");
  const lines = validIdList(sp.get("lines"), "line ids", 6);
  const next = sp.get("next") ? validId(sp.get("next"), "stop id") : undefined;
  const mode = filterModes(sp.get("mode"), PLANNER_MODES)[0];
  return ok(await getDepartures(stop, lines, { nextStopId: next, mode }));
});
