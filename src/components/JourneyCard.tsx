"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { describeSchedule } from "@/lib/domain/schedule";
import { clock } from "@/lib/ui/format";
import { DeparturesPanel, boardingPoint } from "./Departures";
import { UpcomingSummary } from "./Upcoming";
import type { SavedJourneyStatus } from "@/lib/client/journeyStatus";
import type { SavedJourney } from "@/lib/domain/types";
import { journeyTitle } from "@/lib/storage/journeys";
import { ChevronRight, PinIcon, WalkIcon } from "./icons";
import { ImpactBadge, LineChip } from "./status";
import { Skeleton } from "./states";

export function RouteSummary({ journey }: { journey: SavedJourney }) {
  const legs = journey.usualRoute?.legs ?? [];
  if (legs.length === 0) return <p className="text-sm text-muted">Route not loaded yet</p>;
  return (
    <div className="flex flex-wrap items-center gap-1 text-xs" aria-label="Usual route">
      {legs.map((leg, i) => (
        <span key={i} className="inline-flex items-center gap-1">
          {i > 0 && <span aria-hidden className="text-muted">›</span>}
          {leg.isWalking ? (
            <span className="inline-flex items-center text-muted" title="Walk">
              <WalkIcon width={14} height={14} />
              <span className="sr-only">Walk</span>
            </span>
          ) : leg.lineIds.length ? (
            leg.lineIds.map((id, k) => <LineChip key={id} id={id} name={leg.lineNames[k] ?? id} mode={leg.mode} />)
          ) : (
            <LineChip name={leg.mode} mode={leg.mode} />
          )}
        </span>
      ))}
    </div>
  );
}

export function JourneyCard({
  journey,
  status,
  loading,
  controls,
}: {
  journey: SavedJourney;
  status?: SavedJourneyStatus;
  loading?: boolean;
  controls?: ReactNode;
}) {
  const a = status?.assessment;
  const title = journeyTitle(journey);
  const upNext = status?.upNextAt;
  const [showDeps, setShowDeps] = useState<boolean | null>(null);
  const depsOpen = showDeps ?? Boolean(upNext); // open automatically when the trip is up next
  const canShowDeps = Boolean(boardingPoint(journey));
  return (
    <article className={`card flex flex-col gap-3 p-4 ${upNext ? "border-brand ring-1 ring-brand/30" : ""}`} aria-label={title}>
      {(upNext || journey.schedule) && (
        <p className="-mb-1 flex flex-wrap items-center gap-2 text-xs font-semibold">
          {upNext && <span className="rounded-full bg-brand px-2 py-0.5 text-white">Up next · {clock(upNext)}</span>}
          {journey.schedule && <span className="text-muted">{describeSchedule(journey.schedule)}</span>}
        </p>
      )}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 truncate text-base font-bold">
            {journey.pinned && <PinIcon width={14} height={14} className="shrink-0 text-brand" aria-label="Pinned" />}
            <span className="truncate">{title}</span>
          </h3>
          {journey.name && (
            <p className="truncate text-sm text-ink-soft">
              {journey.origin.name} → {journey.destination.name}
            </p>
          )}
        </div>
        {a ? (
          <ImpactBadge impact={a.impact} size="sm" />
        ) : loading ? (
          <Skeleton className="h-6 w-28 rounded-full" />
        ) : (
          <ImpactBadge impact="unknown" size="sm" />
        )}
      </div>

      <RouteSummary journey={journey} />

      <div className="text-sm text-ink-soft">
        {a ? (
          <p>{a.explanation}</p>
        ) : loading ? (
          <span className="sr-only">Checking status…</span>
        ) : !journey.usualRoute ? (
          <p>Open this journey to load live route options and check for disruption.</p>
        ) : (
          <p>Live status couldn&apos;t be checked right now.</p>
        )}
        {status?.alternativeMayExist && (
          <p className="mt-1 font-semibold text-possible">
            Another route seen when you saved this avoids the affected line. Check alternatives for current options.
          </p>
        )}
      </div>

      {status?.upcoming && <UpcomingSummary items={status.upcoming} hasSchedule={Boolean(journey.schedule)} />}

      {depsOpen && canShowDeps && <DeparturesPanel journey={journey} />}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {controls}
          {canShowDeps && (
            <button type="button" className="btn-ghost min-h-10 px-2 text-xs" aria-expanded={depsOpen} onClick={() => setShowDeps(!depsOpen)}>
              {depsOpen ? "Hide departures" : "Leaving now?"}
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {a && a.impact !== "good" && a.impact !== "unknown" && (
            <Link href={`/journeys/${journey.id}/alternatives`} className="btn-secondary min-h-10 text-xs">
              Find alternatives
            </Link>
          )}
          <Link href={`/journeys/${journey.id}`} className="btn-primary min-h-10 text-xs" aria-label={`Open details for ${title}`}>
            Details <ChevronRight width={16} height={16} />
          </Link>
        </div>
      </div>
    </article>
  );
}
