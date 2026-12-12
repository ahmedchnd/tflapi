import { NextResponse } from "next/server";
import type { ApiSuccess } from "@/lib/domain/types";
import type { HealthData } from "@/lib/domain/api-types";
import { hasAppKey } from "@/lib/tfl/client";
import { isDemoMode } from "@/lib/tfl/service";

export const dynamic = "force-dynamic";

/** GET /api/health — configuration status for the Settings screen. Never returns secret values. */
export function GET() {
  const n = Number(process.env.API_RATE_LIMIT_PER_MINUTE);
  const body: ApiSuccess<HealthData> = {
    data: {
      demoMode: isDemoMode(),
      hasAppKey: hasAppKey(),
      rateLimitPerMinute: Number.isFinite(n) && n > 0 ? n : 120,
    },
    meta: { fetchedAt: new Date().toISOString(), source: isDemoMode() ? "demo" : "tfl", stale: false },
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
