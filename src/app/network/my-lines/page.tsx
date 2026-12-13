"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { RAIL_MODES } from "@/components/NetworkSummary";
import { ErrorState, LoadingList, PageHeader } from "@/components/states";
import { LineChip } from "@/components/status";
import { useApi, useHydrated, useStore } from "@/lib/client/hooks";
import { modeLabel } from "@/lib/domain/status";
import type { LineStatus } from "@/lib/domain/types";
import { MAX_MY_LINES, myLines, toggleMyLine, type MyLine } from "@/lib/storage/prefs";

const MODE_ORDER = ["tube", "elizabeth-line", "overground", "dlr", "tram", "cable-car", "river-bus"];
const modeRank = (m: string) => (MODE_ORDER.includes(m) ? MODE_ORDER.indexOf(m) : MODE_ORDER.length);

function LineToggle({ line, chosen }: { line: MyLine; chosen: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={() => toggleMyLine(line)}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-2 text-sm font-semibold ${
        chosen ? "border-brand bg-brand-soft text-brand-strong" : "border-line bg-surface hover:border-brand"
      }`}
    >
      <span aria-hidden className="w-4 text-center">{chosen ? "✓" : "+"}</span>
      <LineChip id={line.id} name={line.name} mode={line.mode} />
    </button>
  );
}

export default function MyLinesPage() {
  const hydrated = useHydrated();
  const chosen = useStore(myLines);
  const chosenIds = useMemo(() => new Set(chosen.map((l) => l.id)), [chosen]);
  const rail = useApi<LineStatus[]>(`/api/status?modes=${RAIL_MODES}`);
  const [busQuery, setBusQuery] = useState("");
  const q = busQuery.trim().toLowerCase();
  // ~700 bus routes: only loaded once you start searching.
  const bus = useApi<LineStatus[]>(q ? "/api/status?modes=bus" : null);

  const groups = useMemo(() => {
    const byMode = new Map<string, LineStatus[]>();
    for (const l of rail.data ?? []) byMode.set(l.modeName, [...(byMode.get(l.modeName) ?? []), l]);
    return [...byMode.entries()]
      .sort(([a], [b]) => modeRank(a) - modeRank(b))
      .map(([mode, lines]) => [mode, lines.sort((a, b) => a.lineName.localeCompare(b.lineName))] as const);
  }, [rail.data]);

  const busMatches = useMemo(() => {
    if (!q || !bus.data) return [];
    return bus.data
      .filter((l) => l.lineName.toLowerCase().startsWith(q))
      .sort((a, b) => a.lineName.localeCompare(b.lineName, "en", { numeric: true }))
      .slice(0, 24);
  }, [bus.data, q]);

  const full = chosen.length >= MAX_MY_LINES;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Choose your lines"
        back={{ href: "/", label: "Home" }}
        subtitle="Pick the lines and bus routes you use. They'll be shown first in Network now on the home screen. Every line is still a tap away under All lines."
        actions={
          <Link href="/" className="btn-primary">
            Done
          </Link>
        }
      />

      <section className="card space-y-3 p-4 sm:p-5" aria-labelledby="chosen-heading">
        <div className="flex items-center justify-between gap-2">
          <h2 id="chosen-heading" className="section-title">
            Your lines {hydrated && chosen.length > 0 && <span className="text-muted">({chosen.length})</span>}
          </h2>
          {hydrated && chosen.length > 0 && (
            <button type="button" className="text-sm font-semibold text-brand hover:underline" onClick={() => myLines.set([])}>
              Clear all
            </button>
          )}
        </div>
        {!hydrated ? null : chosen.length === 0 ? (
          <p className="text-sm text-ink-soft">None yet. Tap lines below to add them.</p>
        ) : (
          <ul className="flex flex-wrap gap-2" aria-label="Chosen lines">
            {chosen.map((l) => (
              <li key={l.id}>
                <button
                  type="button"
                  onClick={() => toggleMyLine(l)}
                  aria-label={`Remove ${l.name}`}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface px-2 text-sm hover:border-major"
                >
                  <LineChip id={l.id} name={l.name} mode={l.mode} />
                  <span aria-hidden className="text-muted">✕</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {full && <p className="text-sm text-minor">You can choose up to {MAX_MY_LINES} lines.</p>}
      </section>

      <section className="card space-y-3 p-4 sm:p-5" aria-labelledby="bus-heading">
        <h2 id="bus-heading" className="section-title">
          Bus routes
        </h2>
        <div>
          <label htmlFor="bus-route" className="label">
            Find a bus route
          </label>
          <input
            id="bus-route"
            className="input max-w-xs"
            inputMode="search"
            placeholder="e.g. 73 or N15"
            value={busQuery}
            onChange={(e) => setBusQuery(e.target.value)}
          />
        </div>
        {q && bus.loading && <LoadingList count={1} label="Loading bus routes" />}
        {q && bus.error && !bus.data && <ErrorState error={bus.error} onRetry={bus.refresh} compact />}
        {q && bus.data && busMatches.length === 0 && <p className="text-sm text-ink-soft">No bus route starts with “{busQuery.trim()}”.</p>}
        {busMatches.length > 0 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Matching bus routes">
            {busMatches.map((l) => (
              <LineToggle key={l.lineId} line={{ id: l.lineId, name: l.lineName, mode: "bus" }} chosen={chosenIds.has(l.lineId)} />
            ))}
          </div>
        )}
      </section>

      {rail.loading && <LoadingList count={3} label="Loading lines" />}
      {!rail.data && rail.error && <ErrorState error={rail.error} onRetry={rail.refresh} context="The list of lines couldn't be loaded." />}
      {groups.map(([mode, lines]) => (
        <section key={mode} className="card space-y-3 p-4 sm:p-5" aria-labelledby={`mode-${mode}`}>
          <h2 id={`mode-${mode}`} className="section-title">
            {modeLabel(mode)}
          </h2>
          <div className="flex flex-wrap gap-2" role="group" aria-label={modeLabel(mode)}>
            {lines.map((l) => (
              <LineToggle key={l.lineId} line={{ id: l.lineId, name: l.lineName, mode: l.modeName }} chosen={chosenIds.has(l.lineId)} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
