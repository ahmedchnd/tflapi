import type { NextRequest } from "next/server";
import { BadRequest, filterModes, handler, ok, validIdList } from "@/lib/server/api";
import { getStatusByLineIds, getStatusByModes, STATUS_MODES } from "@/lib/tfl/service";

export const dynamic = "force-dynamic";

/**
 * GET /api/status?modes=tube,dlr  — status for every line of the given modes
 * GET /api/status?lines=victoria,11 — status for specific lines
 */
export const GET = handler(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  if (sp.get("lines")) {
    return ok(await getStatusByLineIds(validIdList(sp.get("lines"), "line ids")));
  }
  const modes = filterModes(sp.get("modes"), STATUS_MODES);
  if (modes.length === 0) throw new BadRequest("Provide at least one supported mode or line id.");
  return ok(await getStatusByModes(modes));
});
