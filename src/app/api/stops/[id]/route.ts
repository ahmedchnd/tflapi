import type { NextRequest } from "next/server";
import { handler, ok, validId } from "@/lib/server/api";
import { getArrivalsBoard } from "@/lib/tfl/service";

export const dynamic = "force-dynamic";

/**
 * GET /api/stops/{id}?only={childStopId}
 * Stop details plus live arrivals for the stop (or its child stations/stops).
 */
export const GET = handler(async (req: NextRequest) => {
  const id = validId(req.nextUrl.pathname.split("/").pop() ?? null, "stop id");
  const only = req.nextUrl.searchParams.get("only");
  const board = await getArrivalsBoard(id, only ? validId(only, "stop id") : undefined);
  const warnings =
    board.data.failedStopIds.length > 0
      ? [`Arrivals couldn't be loaded for ${board.data.failedStopIds.length} of the stops here.`]
      : undefined;
  return ok(board, warnings);
});
