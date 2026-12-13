"use client";

import { useApi, useNow } from "@/lib/client/hooks";
import type { ApiMeta, Arrival, SavedJourney } from "@/lib/domain/types";
import { lineLabel } from "@/lib/domain/status";
import { clock, countdown, shortStopName } from "@/lib/ui/format";
import { WalkIcon } from "./icons";
import { ErrorState, Freshness, Skeleton } from "./states";
import { LineChip } from "./status";

interface DeparturesData {
  stopId: string;
  lineIds: string[];
  direction: "inbound" | "outbound" | null;
  directionFiltered: boolean;
  arrivals: Arrival[];
}

/** Where the journey's first ride starts, and how long the walk to it took when saved. */
export function boardingPoint(journey: SavedJourney) {
  const legs = journey.usualRoute?.legs ?? [];
  const idx = legs.findIndex((l) => !l.isWalking);
  if (idx < 0) return null;
  const leg = legs[idx];
  if (!leg.stopIds[0] || leg.lineIds.length === 0) return null;
  const walking = legs.slice(0, idx);
  const walkKnown = walking.every((l) => l.durationMinutes != null);
  return {
    leg,
    stopId: leg.stopIds[0],
    nextStopId: leg.stopIds[1],
    walkMinutes: walking.length === 0 ? 0 : walkKnown ? walking.reduce((s, l) => s + (l.durationMinutes ?? 0), 0) : undefined,
    boardingName: leg.summary,
  };
}

function secondsUntil(a: Arrival, meta: ApiMeta, now: number): number {
  if (meta.source === "demo" || !a.expectedArrival) return a.timeToStationSeconds;
  return Math.max(0, (new Date(a.expectedArrival).getTime() - now) / 1000);
}

export function DeparturesPanel({ journey }: { journey: SavedJourney }) {
  const bp = boardingPoint(journey);
  const url = bp
    ? `/api/departures?${new URLSearchParams({
        stop: bp.stopId,
        lines: bp.leg.lineIds.join(","),
        mode: bp.leg.mode,
        ...(bp.nextStopId ? { next: bp.nextStopId } : {}),
      }).toString()}`
    : null;
  const deps = useApi<DeparturesData>(url, { refreshIntervalMs: 30_000 });
  const now = useNow(5_000);

  if (!bp) {
    return <p className="text-sm text-ink-soft">Live departures need a saved route. Open the journey to choose your usual route.</p>;
  }

  const lineNames = bp.leg.lineIds.map((id, i) => lineLabel(bp.leg.lineNames[i] ?? id, bp.leg.mode)).join(" or ");
  const walkSecs = (bp.walkMinutes ?? 0) * 60;

  return (
    <div className="rounded-xl border border-line bg-canvas/60 p-3" aria-live="polite">
      <p className="text-sm font-semibold">Next {lineNames} departures</p>
      <p className="text-xs text-muted">
        {bp.leg.summary}
        {deps.data && !deps.data.directionFiltered && " · all directions shown"}
      </p>
      {bp.walkMinutes != null && bp.walkMinutes > 0 && (
        <p className="mt-1 inline-flex items-center gap-1 text-xs text-ink-soft">
          <WalkIcon width={14} height={14} /> About {bp.walkMinutes} min walk first (TfL&apos;s estimate when you saved this route)
        </p>
      )}

      {deps.loading && (
        <div className="mt-2 space-y-2" role="status" aria-label="Loading departures">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      )}
      {deps.error && !deps.data && <div className="mt-2"><ErrorState error={deps.error} onRetry={deps.refresh} compact context="Departures couldn't be loaded." /></div>}

      {deps.data && deps.meta && (
        <>
          {deps.data.arrivals.length === 0 ? (
            <p className="mt-2 text-sm text-ink-soft">No departures predicted right now. Services may not be running at this time.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {deps.data.arrivals.slice(0, 4).map((a) => {
                const s = secondsUntil(a, deps.meta as ApiMeta, now);
                const tooSoon = walkSecs > 0 && s < walkSecs;
                return (
                  <li key={a.id} className={`flex items-center justify-between gap-2 py-1.5 ${tooSoon ? "opacity-50" : ""}`}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <LineChip id={a.lineId} name={a.lineName} mode={a.modeName} />
                        <span className="truncate text-sm font-semibold">{a.destinationName ? shortStopName(a.destinationName) : a.towards ?? ""}</span>
                      </div>
                      <p className="truncate text-xs text-muted">
                        {[a.platformName, tooSoon ? "probably too soon to catch" : null].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-bold tabular-nums">{countdown(s)}</p>
                      {deps.meta?.source !== "demo" && a.expectedArrival && <p className="text-[11px] text-muted">{clock(a.expectedArrival)}</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-1">
            <Freshness meta={deps.meta} refreshing={deps.refreshing} onRefresh={deps.refresh} label={deps.meta.source === "demo" ? "Demo predictions" : "Live"} staleAfterS={90} error={deps.error} />
          </div>
        </>
      )}
    </div>
  );
}
