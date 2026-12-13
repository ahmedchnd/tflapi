"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { RAIL_MODES } from "@/components/NetworkSummary";
import { ErrorState, Freshness, LoadingList, PageHeader } from "@/components/states";
import { LevelBadge, LineChip, LiveDot } from "@/components/status";
import { useApi } from "@/lib/client/hooks";
import { LEVEL_RANK, modeLabel } from "@/lib/domain/status";
import type { LineStatus } from "@/lib/domain/types";
import { dateTime } from "@/lib/ui/format";

const FILTERS = [
  { key: "all", label: "All rail & river" },
  { key: "tube", label: "Underground" },
  { key: "overground", label: "Overground" },
  { key: "elizabeth-line", label: "Elizabeth line" },
  { key: "dlr", label: "DLR" },
  { key: "tram", label: "Trams" },
  { key: "river-bus", label: "River" },
  { key: "cable-car", label: "Cable car" },
  { key: "bus", label: "Buses" },
  { key: "national-rail", label: "National Rail" },
] as const;

type FilterKey = (typeof FILTERS)[number]["key"];

function LineRow({ line, planned }: { line: LineStatus; planned: boolean }) {
  // In the "Now" view, future entries (isNow: false) never stand in for the current status.
  const shown = planned ? line.statuses : line.statuses.filter((s) => s.isNow);
  const hasDetail = shown.some((s) => s.reason);
  return (
    <li className="py-3">
      <details className="group">
        <summary className={`flex list-none flex-wrap items-center justify-between gap-2 ${hasDetail ? "cursor-pointer" : "cursor-default"}`}>
          <span className="flex items-center gap-2">
            <LineChip id={line.lineId} name={line.lineName} mode={line.modeName} />
            <span className="text-xs text-muted">{modeLabel(line.modeName)}</span>
          </span>
          <span className="flex flex-wrap items-center gap-1.5">
            {shown.length === 0 && <LevelBadge level={line.worstLevel} text={line.worstLevel === "good" ? "Good Service" : undefined} />}
            {/* TfL can list the same status once per date range; show each badge once. */}
            {shown
              .filter((s, i) => shown.findIndex((o) => o.description === s.description && o.level === s.level) === i)
              .map((s, i) => (
                <LevelBadge key={i} level={s.level} text={s.description} />
              ))}
            {!planned && line.worstLevel !== "good" && shown.length > 0 && <LiveDot />}
            {hasDetail && <span className="text-xs font-semibold text-brand group-open:hidden">Details</span>}
          </span>
        </summary>
        {hasDetail && (
          <div className="mt-2 space-y-2">
            {shown
              .filter((s) => s.reason)
              .map((s, i) => (
                <div key={i} className="rounded-xl bg-canvas p-3 text-sm">
                  <p className="text-ink">{s.reason}</p>
                  <p className="mt-1 text-xs text-muted">
                    TfL status: {s.description}
                    {s.category ? ` · ${s.category === "PlannedWork" ? "Planned work" : s.category === "RealTime" ? "Live incident" : s.category}` : ""}
                    {s.validFrom && ` · from ${dateTime(s.validFrom)}`}
                    {s.validTo && ` until ${dateTime(s.validTo)}`}
                    {(s.periods?.length ?? 0) > 1 && ` (+${(s.periods?.length ?? 1) - 1} more dates)`}
                    {s.section?.resolved && ` · affects stations ${s.section.text}`}
                  </p>
                </div>
              ))}
          </div>
        )}
      </details>
    </li>
  );
}

function NetworkView() {
  const params = useSearchParams();
  const [filter, setFilter] = useState<FilterKey>("all");
  const [onlyIssues, setOnlyIssues] = useState(params.get("filter") === "disrupted");
  const [query, setQuery] = useState("");

  const [view, setView] = useState<"now" | "planned">("now");
  const isBus = filter === "bus";
  const planned = view === "planned" && !isBus;
  const modes = filter === "all" ? RAIL_MODES : filter;
  const { data: raw, meta, error, loading, refreshing, refresh } = useApi<LineStatus[]>(
    `/api/status?modes=${modes}${planned ? "&upcoming=7" : ""}`,
    { refreshIntervalMs: planned ? 30 * 60_000 : 120_000 },
  );

  // In the planned view, keep only changes that aren't in effect yet.
  const data = useMemo(() => {
    if (!raw || !planned) return raw;
    return raw
      .map((l) => ({ ...l, statuses: l.statuses.filter((e) => !e.isNow && e.level !== "good") }))
      .filter((l) => l.statuses.length > 0)
      .map((l) => ({ ...l, worstLevel: l.statuses.reduce((w, e) => (LEVEL_RANK[e.level] > LEVEL_RANK[w] ? e.level : w), "good" as LineStatus["worstLevel"]) }));
  }, [raw, planned]);

  const lines = useMemo(() => {
    let l = [...(data ?? [])];
    if (onlyIssues || (isBus && !query)) l = l.filter((x) => x.worstLevel !== "good");
    if (query) l = l.filter((x) => x.lineName.toLowerCase().includes(query.toLowerCase()));
    return l.sort(
      (a, b) =>
        LEVEL_RANK[b.worstLevel] - LEVEL_RANK[a.worstLevel] ||
        a.lineName.localeCompare(b.lineName, "en", { numeric: true }),
    );
  }, [data, onlyIssues, isBus, query]);

  const counts = useMemo(() => {
    const d = data ?? [];
    return { total: d.length, issues: d.filter((x) => x.worstLevel !== "good").length };
  }, [data]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Network status"
        subtitle="Live line status from TfL's Unified API."
        actions={
          <Link href="/network/my-lines" className="btn-secondary">
            Choose your lines
          </Link>
        }
      />

      <div role="group" aria-label="Filter by mode" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => {
              setFilter(f.key);
              setQuery("");
            }}
            className={`min-h-10 shrink-0 rounded-xl border px-3 text-sm font-semibold ${
              filter === f.key ? "border-brand bg-brand-soft text-brand-strong" : "border-line bg-surface"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {!isBus && (
        <div role="group" aria-label="Time" className="flex gap-2">
          {(
            [
              ["now", "Now"],
              ["planned", "Planned · next 7 days"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={view === k}
              onClick={() => setView(k)}
              className={`min-h-10 rounded-xl border px-3 text-sm font-semibold ${view === k ? "border-ink bg-ink text-white" : "border-line bg-surface"}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex min-h-10 items-center gap-2 text-sm font-semibold">
          <input type="checkbox" className="h-5 w-5 accent-[var(--color-brand)]" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} />
          Only show lines with issues
        </label>
        <Freshness meta={meta} refreshing={refreshing} onRefresh={refresh} error={error} />
      </div>

      {(isBus || filter === "national-rail") && (
        <div>
          <label htmlFor="line-filter" className="label">
            {isBus ? "Find a bus route" : "Find an operator"}
          </label>
          <input id="line-filter" className="input max-w-xs" inputMode={isBus ? "search" : "text"} placeholder={isBus ? "e.g. 73" : "e.g. Southern"} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      )}

      {isBus && (
        <p className="text-sm text-ink-soft">
          {query ? "Showing matching routes." : "TfL runs hundreds of bus routes, so only those with reported issues are listed. Search to see any route."}{" "}
          “Special Service” usually means a diversion or change on part of the route.
        </p>
      )}
      {filter === "national-rail" && (
        <p className="text-sm text-ink-soft">
          National Rail status is shown at operator level as published through TfL&apos;s feed. It is not a complete picture of every
          National Rail service; check the operator for details.
        </p>
      )}

      {loading && <LoadingList count={4} label="Loading line status" />}
      {!data && error && <ErrorState error={error} onRetry={refresh} context="Line status couldn't be loaded." />}

      {data && (
        <section className="card px-4 py-1" aria-label="Lines">
          <p className="border-b border-line py-2 text-sm font-semibold" aria-live="polite">
            {planned
              ? counts.total === 0
                ? "No planned changes announced for these lines in the next 7 days."
                : `Planned changes on ${counts.total} line${counts.total === 1 ? "" : "s"} in the next 7 days.`
              : counts.issues === 0
              ? `No disruption reported on ${counts.total} ${isBus ? "routes" : "lines"}.`
              : `${counts.issues} of ${counts.total} ${isBus ? "routes" : "lines"} with reported issues.`}
          </p>
          {lines.length === 0 ? (
            <p className="py-4 text-sm text-ink-soft">{query ? "No matches." : "Nothing to show with these filters."}</p>
          ) : (
            <ul className="divide-y divide-line">
              {lines.map((l) => (
                <LineRow key={l.lineId} line={l} planned={planned} />
              ))}
            </ul>
          )}
        </section>
      )}

      <p className="text-xs text-muted">
        Coverage: services that publish status through the TfL Unified API: London Underground, London Overground, Elizabeth line,
        DLR, London Trams, TfL buses, river services, the cable car, and operator-level National Rail status. Other operators in
        Greater London aren&apos;t covered.
      </p>
    </div>
  );
}

export default function NetworkPage() {
  return (
    <Suspense fallback={<LoadingList label="Loading" />}>
      <NetworkView />
    </Suspense>
  );
}
