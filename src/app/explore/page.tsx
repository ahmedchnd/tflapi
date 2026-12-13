"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronRight, LocateIcon, StarIcon } from "@/components/icons";
import { LocationSearch } from "@/components/LocationSearch";
import { EmptyState, ErrorState, Freshness, LoadingList, PageHeader } from "@/components/states";
import { LineChip } from "@/components/status";
import { MapsLink } from "@/components/MapsLink";
import { useApi, useHydrated, useStore } from "@/lib/client/hooks";
import { modeLabel } from "@/lib/domain/status";
import type { Location, StopSummary } from "@/lib/domain/types";
import { favouriteStops } from "@/lib/storage/prefs";

type GeoState = { kind: "idle" } | { kind: "asking" } | { kind: "denied"; message: string } | { kind: "ok"; lat: number; lon: number };

function Nearby() {
  const [geo, setGeo] = useState<GeoState>({ kind: "idle" });
  const url = geo.kind === "ok" ? `/api/nearby?lat=${geo.lat}&lon=${geo.lon}&radius=600` : null;
  const nearby = useApi<StopSummary[]>(url);

  const ask = () => {
    if (!("geolocation" in navigator)) {
      setGeo({ kind: "denied", message: "Your browser doesn't support location." });
      return;
    }
    setGeo({ kind: "asking" });
    navigator.geolocation.getCurrentPosition(
      (p) => setGeo({ kind: "ok", lat: Number(p.coords.latitude.toFixed(4)), lon: Number(p.coords.longitude.toFixed(4)) }),
      (e) =>
        setGeo({
          kind: "denied",
          message: e.code === e.PERMISSION_DENIED ? "Location permission was not granted." : "Your location couldn't be found.",
        }),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  };

  return (
    <section className="card space-y-3 p-4 sm:p-5" aria-labelledby="nearby-heading">
      <h2 id="nearby-heading" className="section-title">
        Nearby stops
      </h2>
      {geo.kind !== "ok" && (
        <>
          <p className="text-sm text-ink-soft">
            Find stations and stops within about 600 m. Your browser will ask for permission; your location is only used for this
            search and isn&apos;t stored.
          </p>
          <button type="button" className="btn-secondary" onClick={ask} disabled={geo.kind === "asking"}>
            <LocateIcon width={18} height={18} /> {geo.kind === "asking" ? "Finding your location…" : "Use my location"}
          </button>
          {geo.kind === "denied" && <p className="text-sm text-ink-soft">{geo.message} You can search by name above instead.</p>}
        </>
      )}
      {nearby.loading && <LoadingList count={2} label="Finding nearby stops" />}
      {nearby.error && !nearby.data && <ErrorState error={nearby.error} onRetry={nearby.refresh} compact />}
      {nearby.data && (
        <>
          <Freshness meta={nearby.meta} refreshing={nearby.refreshing} onRefresh={nearby.refresh} label="Found" />
          {nearby.data.length === 0 ? (
            <p className="text-sm text-ink-soft">No TfL stops found within 600 m.</p>
          ) : (
            <ul className="divide-y divide-line">
              {nearby.data.slice(0, 15).map((s) => (
                <li key={s.id} className="flex items-center gap-2">
                  <Link href={`/explore/${s.id}`} className="flex min-w-0 flex-1 items-center justify-between gap-3 py-2.5 hover:bg-canvas">
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {s.name} {s.indicator && <span className="text-sm font-normal text-muted">{s.indicator}</span>}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {s.lines.slice(0, 8).map((l) => (
                          <LineChip key={l.id} id={l.id} name={l.name} mode={s.modes[0]} />
                        ))}
                      </div>
                    </div>
                    <span className="flex shrink-0 flex-col items-end text-sm">
                      <span className="text-muted">{s.distanceMetres != null ? `${Math.round(s.distanceMetres)} m` : ""}</span>
                      <span className="inline-flex items-center font-semibold text-brand">
                        Live times <ChevronRight width={14} height={14} />
                      </span>
                    </span>
                  </Link>
                  <MapsLink lat={s.lat} lon={s.lon} name={s.name} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

export default function ExplorePage() {
  const router = useRouter();
  const hydrated = useHydrated();
  const favs = useStore(favouriteStops);
  const [notice, setNotice] = useState<string | null>(null);

  const open = (l: Location | null) => {
    if (!l) return;
    if (!l.stopId) {
      setNotice("Live arrivals need a station or stop. Postcodes can be used for journey planning only.");
      return;
    }
    router.push(`/explore/${encodeURIComponent(l.stopId)}`);
  };

  return (
    <div className="space-y-5">
      <PageHeader title="Live arrivals" subtitle="Search any TfL station, bus stop or pier for live arrivals." />
      <div className="card p-4 sm:p-5">
        <LocationSearch label="Station or stop" value={null} onChange={open} placeholder="e.g. Oxford Circus, King's Cross" />
        {notice && <p className="mt-2 text-sm text-ink-soft">{notice}</p>}
      </div>

      <section aria-labelledby="fav-heading" className="space-y-3">
        <h2 id="fav-heading" className="section-title">
          Favourite stops
        </h2>
        {!hydrated ? (
          <LoadingList count={1} label="Loading favourites" />
        ) : favs.length === 0 ? (
          <EmptyState title="No favourite stops yet">
            Open a stop and tap <StarIcon width={14} height={14} className="inline" /> to keep it here for quick access.
          </EmptyState>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {favs.map((f) => (
              <li key={f.id}>
                <Link href={`/explore/${f.id}`} className="card flex min-h-14 items-center justify-between gap-2 p-3 hover:border-brand">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{f.name}</span>
                    <span className="block truncate text-xs text-muted">
                      {f.modes.map(modeLabel).join(", ")}
                      {f.towards ? ` · towards ${f.towards}` : ""}
                    </span>
                  </span>
                  <ChevronRight className="shrink-0 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Nearby />
    </div>
  );
}
