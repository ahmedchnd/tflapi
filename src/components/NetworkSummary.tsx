"use client";

import Link from "next/link";
import { LEVEL_RANK, modeLabel } from "@/lib/domain/status";
import type { LineStatus } from "@/lib/domain/types";
import { useApi } from "@/lib/client/hooks";
import { ChevronRight } from "./icons";
import { ErrorState, Freshness, Skeleton } from "./states";
import { LevelBadge, LineChip } from "./status";

export const RAIL_MODES = "tube,overground,elizabeth-line,dlr,tram,cable-car,river-bus";

export function summarise(lines: LineStatus[]) {
  const disrupted = lines
    .filter((l) => l.worstLevel !== "good")
    .sort((a, b) => LEVEL_RANK[b.worstLevel] - LEVEL_RANK[a.worstLevel] || a.lineName.localeCompare(b.lineName));
  const serious = disrupted.filter((l) => LEVEL_RANK[l.worstLevel] >= LEVEL_RANK.major);
  return { total: lines.length, good: lines.length - disrupted.length, disrupted, serious };
}

export function NetworkSummary() {
  const { data, meta, error, loading, refreshing, refresh } = useApi<LineStatus[]>(`/api/status?modes=${RAIL_MODES}`, {
    refreshIntervalMs: 120_000,
  });

  return (
    <section aria-labelledby="network-heading" className="card p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="network-heading" className="section-title">
          Network now
        </h2>
        <Link href="/network" className="inline-flex items-center text-sm font-semibold text-brand hover:underline">
          All lines <ChevronRight width={16} height={16} />
        </Link>
      </div>

      {loading && (
        <div role="status" aria-label="Loading network status">
          <Skeleton className="mb-2 h-6 w-2/3" />
          <Skeleton className="mb-2 h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
        </div>
      )}
      {!data && error && <ErrorState error={error} onRetry={refresh} compact context="Network status couldn't be loaded." />}

      {data && (() => {
        const s = summarise(data);
        return (
          <>
            <p className="text-base font-semibold">
              {s.disrupted.length === 0 ? (
                <>No disruption reported on Tube, Overground, Elizabeth line, DLR, Trams, River or Cable car.</>
              ) : (
                <>
                  Good service on {s.good} of {s.total} lines.{" "}
                  <span className={s.serious.length ? "text-major" : "text-minor"}>
                    {s.disrupted.length} line{s.disrupted.length === 1 ? " has" : "s have"} reported issues
                    {s.serious.length ? `, ${s.serious.length} serious` : ""}.
                  </span>
                </>
              )}
            </p>
            {s.disrupted.length > 0 && (
              <ul className="mt-3 divide-y divide-line" aria-label="Most significant disruptions">
                {s.disrupted.slice(0, 5).map((l) => {
                  const entry = l.statuses.find((e) => e.level === l.worstLevel) ?? l.statuses[0];
                  return (
                    <li key={l.lineId} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-start sm:gap-3">
                      <div className="flex shrink-0 items-center gap-2 sm:w-56">
                        <LineChip id={l.lineId} name={l.lineName} mode={l.modeName} />
                        <span className="text-xs text-muted">{modeLabel(l.modeName)}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <LevelBadge level={l.worstLevel} text={entry?.description} />
                        {entry?.reason && <p className="mt-1 line-clamp-2 text-sm text-ink-soft">{entry.reason}</p>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {s.disrupted.length > 5 && (
              <Link href="/network?filter=disrupted" className="mt-2 inline-block text-sm font-semibold text-brand hover:underline">
                See all {s.disrupted.length} lines with issues
              </Link>
            )}
            <p className="mt-3 text-xs text-muted">Bus and National Rail status are on the Network page.</p>
            <div className="mt-2">
              <Freshness meta={meta} refreshing={refreshing} onRefresh={refresh} error={error} />
            </div>
          </>
        );
      })()}
    </section>
  );
}
