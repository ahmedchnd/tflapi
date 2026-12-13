"use client";

import Link from "next/link";
import { LEVEL_RANK, modeLabel } from "@/lib/domain/status";
import type { LineStatus } from "@/lib/domain/types";
import { useApi, useHydrated, useStore } from "@/lib/client/hooks";
import { myLines, type MyLine } from "@/lib/storage/prefs";
import { ChevronRight } from "./icons";
import { ErrorState, Freshness, Skeleton } from "./states";
import { ExpandableText } from "./ExpandableText";
import { LevelBadge, LineChip, LiveDot } from "./status";

export const RAIL_MODES = "tube,overground,elizabeth-line,dlr,tram,cable-car,river-bus";

export function summarise(lines: LineStatus[]) {
  const disrupted = lines
    .filter((l) => l.worstLevel !== "good")
    .sort((a, b) => LEVEL_RANK[b.worstLevel] - LEVEL_RANK[a.worstLevel] || a.lineName.localeCompare(b.lineName));
  const serious = disrupted.filter((l) => LEVEL_RANK[l.worstLevel] >= LEVEL_RANK.major);
  return { total: lines.length, good: lines.length - disrupted.length, disrupted, serious };
}

function Header({ editLabel }: { editLabel: string }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 id="network-heading" className="section-title">
        Network now
      </h2>
      <div className="flex items-center gap-4">
        <Link href="/network/my-lines" className="text-sm font-semibold text-brand hover:underline">
          {editLabel}
        </Link>
        <Link href="/network" className="inline-flex items-center text-sm font-semibold text-brand hover:underline">
          All lines <ChevronRight width={16} height={16} />
        </Link>
      </div>
    </div>
  );
}

function Loading() {
  return (
    <div role="status" aria-label="Loading network status">
      <Skeleton className="mb-2 h-6 w-2/3" />
      <Skeleton className="mb-2 h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
    </div>
  );
}

export function NetworkSummary() {
  const hydrated = useHydrated();
  const chosen = useStore(myLines);
  return (
    <section aria-labelledby="network-heading" className="card p-4 sm:p-5">
      {!hydrated ? (
        <>
          <Header editLabel="Choose lines" />
          <Loading />
        </>
      ) : chosen.length > 0 ? (
        <MyLinesSummary chosen={chosen} />
      ) : (
        <AllLinesSummary />
      )}
    </section>
  );
}

/** The user's chosen lines and bus routes, good service included, plus a pointer to the rest. */
function MyLinesSummary({ chosen }: { chosen: MyLine[] }) {
  const ids = chosen.map((l) => l.id).join(",");
  const mine = useApi<LineStatus[]>(`/api/status?lines=${encodeURIComponent(ids)}`, { refreshIntervalMs: 120_000 });
  const rail = useApi<LineStatus[]>(`/api/status?modes=${RAIL_MODES}`, { refreshIntervalMs: 120_000 });

  const rows = chosen
    .map((c, i) => ({ c, i, status: mine.data?.find((l) => l.lineId === c.id) }))
    .sort(
      (a, b) =>
        (b.status ? LEVEL_RANK[b.status.worstLevel] : -1) - (a.status ? LEVEL_RANK[a.status.worstLevel] : -1) || a.i - b.i,
    );
  const withIssues = rows.filter((r) => r.status && r.status.worstLevel !== "good").length;
  // Buses run "routes", everything else "lines".
  const buses = chosen.filter((c) => c.mode === "bus").length;
  const noun = (n: number) =>
    buses === 0 ? (n === 1 ? "line" : "lines") : buses === chosen.length ? (n === 1 ? "bus route" : "bus routes") : "lines and routes";
  const chosenIds = new Set(chosen.map((c) => c.id));
  const othersDisrupted = rail.data ? summarise(rail.data.filter((l) => !chosenIds.has(l.lineId))).disrupted.length : null;

  return (
    <>
      <Header editLabel="Edit lines" />
      {mine.loading && <Loading />}
      {!mine.data && mine.error && <ErrorState error={mine.error} onRetry={mine.refresh} compact context="Status for your lines couldn't be loaded." />}
      {mine.data && (
        <>
          <p className="text-base font-semibold">
            {withIssues === 0 ? (
              <>No disruption reported on your {chosen.length === 1 ? noun(1) : `${chosen.length} ${noun(chosen.length)}`}.</>
            ) : chosen.length === 1 ? (
              <span className="text-major">Your {noun(1)} has reported issues.</span>
            ) : (
              <span className="text-major">
                {withIssues} of your {chosen.length} {noun(chosen.length)} {withIssues === 1 ? "has" : "have"} reported issues.
              </span>
            )}
          </p>
          <ul className="mt-3 divide-y divide-line" aria-label="Your lines">
            {rows.map(({ c, status }) => {
              // Only current entries describe the line now; TfL can also return future ones (isNow: false).
              const current = status?.statuses.filter((e) => e.isNow !== false) ?? [];
              const entry = current.find((e) => e.level === status?.worstLevel);
              const good = status?.worstLevel === "good";
              const planned = status?.statuses.find((e) => e.isNow === false && e.level !== "good");
              return (
                <li key={c.id} className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-start sm:gap-3">
                  <div className="flex shrink-0 items-center gap-2 sm:w-56">
                    <LineChip id={c.id} name={status?.lineName ?? c.name} mode={status?.modeName ?? c.mode} />
                    <span className="text-xs text-muted">{modeLabel(status?.modeName ?? c.mode)}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    {status ? (
                      <span className="flex flex-wrap items-center gap-2">
                        <LevelBadge level={status.worstLevel} text={entry?.description} />
                        {!good && entry && <LiveDot />}
                      </span>
                    ) : (
                      <span className="text-sm text-muted">No status from TfL for this line right now.</span>
                    )}
                    {!good && entry?.reason && <ExpandableText text={entry.reason} className="mt-1 text-sm text-ink-soft" />}
                    {planned && (
                      <ExpandableText
                        text={`Coming up: ${planned.description}${planned.reason ? ` · ${planned.reason}` : ""}`}
                        className="mt-1 text-xs text-muted"
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {othersDisrupted != null && (
            <Link href="/network?filter=disrupted" className="mt-2 inline-flex items-center text-sm font-semibold text-brand hover:underline">
              {othersDisrupted === 0
                ? "No issues reported on other rail lines"
                : `${othersDisrupted} other line${othersDisrupted === 1 ? " has" : "s have"} issues`}
              <ChevronRight width={16} height={16} />
            </Link>
          )}
          <div className="mt-2">
            <Freshness meta={mine.meta} refreshing={mine.refreshing} onRefresh={mine.refresh} error={mine.error} />
          </div>
        </>
      )}
    </>
  );
}

/** Default view before any lines are chosen: the whole rail network, worst first. */
function AllLinesSummary() {
  const { data, meta, error, loading, refreshing, refresh } = useApi<LineStatus[]>(`/api/status?modes=${RAIL_MODES}`, {
    refreshIntervalMs: 120_000,
  });

  return (
    <>
      <Header editLabel="Choose lines" />

      {loading && <Loading />}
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
                        <span className="flex flex-wrap items-center gap-2">
                          <LevelBadge level={l.worstLevel} text={entry?.description} />
                          <LiveDot />
                        </span>
                        {entry?.reason && <ExpandableText text={entry.reason} className="mt-1 text-sm text-ink-soft" />}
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
            <p className="mt-3 text-xs text-muted">
              <Link href="/network/my-lines" className="font-semibold text-brand hover:underline">
                Choose your lines
              </Link>{" "}
              to see the ones you use first, including bus routes.
            </p>
            <div className="mt-2">
              <Freshness meta={meta} refreshing={refreshing} onRefresh={refresh} error={error} />
            </div>
          </>
        );
      })()}
    </>
  );
}
