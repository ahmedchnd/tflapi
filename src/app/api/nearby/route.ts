import type { NextRequest } from "next/server";
import { BadRequest, handler, ok } from "@/lib/server/api";
import { getNearbyStops } from "@/lib/tfl/service";

export const dynamic = "force-dynamic";

/** GET /api/nearby?lat=51.5&lon=-0.12&radius=500 — coordinates are never logged. */
export const GET = handler(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const lat = Number(sp.get("lat"));
  const lon = Number(sp.get("lon"));
  const radius = Math.min(1000, Math.max(100, Number(sp.get("radius") ?? 500) || 500));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    throw new BadRequest("Invalid coordinates.");
  }
  return ok(await getNearbyStops(lat, lon, radius));
});
