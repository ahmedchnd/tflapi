"use client";

import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { StarIcon } from "@/components/icons";
import { MapsLink } from "@/components/MapsLink";
import { EmptyState, ErrorState, Freshness, LoadingList, PageHeader, Warnings } from "@/components/states";
import { LineChip } from "@/components/status";
import { useApi, useHydrated, useNow, useStore } from "@/lib/client/hooks";
import type { ArrivalsBoardData } from "@/lib/domain/api-types";
import { modeLabel } from "@/lib/domain/status";
import type { ApiMeta, Arrival } from "@/lib/domain/types";
import { favouriteStops, toggleFavouriteStop } from "@/lib/storage/prefs";
import { clock, countdown, shortStopName } from "@/lib/ui/format";

/** Seconds until arrival, kept current between refreshes using TfL's expected time. */
function secondsUntil(a: Arrival, meta: ApiMeta, now: number): number {
  if (meta.source === "demo" || !a.expectedArrival) {
    const elapsed = meta.source === "demo" ? 0 : (now - new Date(meta.fetchedAt).getTime()) / 1000;
    return Math.max(0, a.timeToStationSeconds - elapsed);
  }
  return Math.max(0, (new Date(a.expectedArrival).getTime() - now) / 1000);
}

function ArrivalRow({ a, meta, now }: { a: Arrival; meta: ApiMeta; now: number }) {
  const s = secondsUntil(a, meta, now);
  const dest = a.destinationName ? shortStopName(a.destinationName) : a.towards;
  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <LineChip id={a.lineId} name={a.lineName} mode={a.modeName} />
          <span className="truncate font-semibold">{dest ?? "Destination not given"}</span>
        </div>
        <p className="mt-0.5 truncate text-xs text-muted">
          {[a.platformName, a.towards && a.towards !== dest ? `towards ${a.towards}` : null, a.currentLocation]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-lg font-bold tabular-nums">{countdown(s)}</p>
        {meta.source !== "demo" && a.expectedArrival && <p className="text-xs text-muted">{clock(a.expectedArrival)}</p>}
      </div>
    </li>
  );
}

export default function StopPage() {
  const { stopId } = useParams<{ stopId: string }>();
  const id = decodeURIComponent(stopId);
  const board = useApi<ArrivalsBoardData>(`/api/stops/${encodeURIComponent(id)}`, { refreshIntervalMs: 30_000 });
  const favs = useStore(favouriteStops);
  const hydrated = useHydrated();
  const now = useNow(5_000);
  const [only, setOnly] = useState<string>("all");

  const data = board.data;
  const isFav = hydrated && favs.some((f) => f.id === id);

  const groups = useMemo(() => {
    if (!data) return [];
    const stops = data.queriedStops.filter((s) => only === "all" || s.id === only);
    return stops.map((s) => {
      const arrivals = data.arrivals.filter((a) => a.stopId === s.id);
      // Group by platform (rail) or show as one list (bus stops).
      const byPlatform = new Map<string, Arrival[]>();
      for (const a of arrivals) {
        const key = a.modeName === "bus" ? "" : (a.platformName ?? "");
        byPlatform.set(key, [...(byPlatform.get(key) ?? []), a]);
      }
      return { stop: s, platforms: [...byPlatform.entries()].sort(([x], [y]) => x.localeCompare(y)), count: arrivals.length };
    });
  }, [data, only]);

  if (board.loading) return <LoadingList label="Loading live arrivals" />;
  if (!data) {
    return board.error ? (
      <ErrorState error={board.error} onRetry={board.refresh} context="Live arrivals couldn't be loaded for this stop." />
    ) : null;
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={data.stop.name}
        back={{ href: "/explore", label: "Explore" }}
        subtitle={
          <>
            {data.stop.modes.map(modeLabel).join(", ")}
            {data.stop.indicator && ` · ${data.stop.indicator}`}
            {data.stop.towards && ` · towards ${data.stop.towards}`}
          </>
        }
        actions={
          <>
          <MapsLink lat={data.stop.lat} lon={data.stop.lon} name={data.stop.name} label="Google Maps" />
          <button
            type="button"
            className={`btn-secondary ${isFav ? "border-brand text-brand" : ""}`}
            aria-pressed={isFav}
            onClick={() =>
              toggleFavouriteStop({ id, name: data.stop.name, modes: data.stop.modes, towards: data.stop.towards })
            }
          >
            <StarIcon width={18} height={18} fill={isFav ? "currentColor" : "none"} /> {isFav ? "Saved" : "Save stop"}
          </button>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-good-bg px-2 py-0.5 text-xs font-bold text-good">
          <span aria-hidden className="h-2 w-2 rounded-full bg-good" /> {board.meta?.source === "demo" ? "Demo predictions" : "Live predictions"}
        </span>
        <Freshness meta={board.meta} refreshing={board.refreshing} onRefresh={board.refresh} staleAfterS={90} error={board.error} />
      </div>
      <Warnings warnings={board.meta?.warnings} />

      {data.queriedStops.length > 1 && (
        <div role="group" aria-label="Choose stop" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {[{ id: "all", name: "All" }, ...data.queriedStops].map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={only === s.id}
              onClick={() => setOnly(s.id)}
              className={`min-h-10 shrink-0 rounded-xl border px-3 text-sm font-semibold ${
                only === s.id ? "border-brand bg-brand-soft text-brand-strong" : "border-line bg-surface"
              }`}
            >
              {"indicator" in s && s.indicator ? `${shortStopName(s.name)} (${s.indicator})` : shortStopName(s.name)}
            </button>
          ))}
        </div>
      )}

      {data.arrivals.length === 0 ? (
        <EmptyState title="No arrivals predicted right now">
          TfL isn&apos;t reporting any upcoming arrivals here. Services may not be running at this time, or predictions may not be
          available for this stop.
        </EmptyState>
      ) : (
        groups
          .filter((g) => g.count > 0 || only !== "all")
          .map((g) => (
            <section key={g.stop.id} className="card px-4 py-3" aria-label={g.stop.name}>
              <h2 className="text-base font-bold">
                {g.stop.name}
                {g.stop.indicator && <span className="ml-1 text-sm font-normal text-muted">{g.stop.indicator}</span>}
              </h2>
              {g.count === 0 && <p className="py-2 text-sm text-ink-soft">No arrivals predicted.</p>}
              {g.platforms.map(([platform, arrivals]) => (
                <div key={platform} className="mt-2">
                  {platform && <h3 className="text-xs font-bold uppercase tracking-wide text-muted">{platform}</h3>}
                  <ul className="divide-y divide-line">
                    {arrivals.slice(0, 6).map((a) => (
                      <ArrivalRow key={a.id} a={a} meta={board.meta as ApiMeta} now={now} />
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ))
      )}
      {data.omittedStops.length > 0 && (
        <p className="text-xs text-muted">
          {data.omittedStops.length} more stop{data.omittedStops.length === 1 ? "" : "s"} at this location aren&apos;t shown. Search for
          a specific stop to see its arrivals.
        </p>
      )}
    </div>
  );
}
