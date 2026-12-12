import type { NextRequest } from "next/server";
import { BadRequest, handler, ok } from "@/lib/server/api";
import { searchLocations } from "@/lib/tfl/service";

export const dynamic = "force-dynamic";

/** GET /api/search?q=waterloo — stations, stops and piers (plus postcodes). */
export const GET = handler(async (req: NextRequest) => {
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  if (q.length < 2) throw new BadRequest("Type at least two characters.");
  if (q.length > 80 || /[<>{}\\]/.test(q)) throw new BadRequest("That search can't be used.");
  return ok(await searchLocations(q));
});
