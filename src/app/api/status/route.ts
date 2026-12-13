import type { NextRequest } from "next/server";
import { BadRequest, filterModes, handler, ok, validIdList } from "@/lib/server/api";
import {
  getStatusByLineIds,
  getStatusByModes,
  getUpcomingByLineIds,
  getUpcomingByModes,
  STATUS_MODES,
} from "@/lib/tfl/service";

export const dynamic = "force-dynamic";

/**
 * GET /api/status?modes=tube,dlr      — current status for every line of the given modes
 * GET /api/status?lines=victoria,11   — current status for specific lines (with resolved sections)
 * Add &upcoming=7 to get statuses for the next N days (1–14) instead, e.g. planned works.
 */
export const GET = handler(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const upcomingParam = sp.get("upcoming");
  const days = upcomingParam ? Math.round(Number(upcomingParam)) : 0;
  if (upcomingParam && !(days >= 1 && days <= 14)) throw new BadRequest("upcoming must be between 1 and 14 days.");

  if (sp.get("lines")) {
    const ids = validIdList(sp.get("lines"), "line ids");
    return ok(days ? await getUpcomingByLineIds(ids, days) : await getStatusByLineIds(ids));
  }
  const modes = filterModes(sp.get("modes"), STATUS_MODES);
  if (modes.length === 0) throw new BadRequest("Provide at least one supported mode or line id.");
  if (days && modes.includes("bus")) throw new BadRequest("Planned works for buses aren't supported.");
  return ok(days ? await getUpcomingByModes(modes, days) : await getStatusByModes(modes));
}, 1);
