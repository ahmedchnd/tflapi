"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { planUrl } from "@/components/JourneyForm";
import { RouteOptionCard } from "@/components/RouteOption";
import { EmptyState, ErrorState, Freshness, LoadingList, PageHeader, Warnings } from "@/components/states";
import { LineChip } from "@/components/status";
import { useApi, useHydrated, useSavedJourneys } from "@/lib/client/hooks";
import { useSavedJourneyStatuses } from "@/lib/client/journeyStatus";
import { rankOptions, type SortKey } from "@/lib/domain/alternatives";
import type { JourneyPlanData } from "@/lib/domain/api-types";
import type { RouteAssessment, RouteOption, SavedJourney } from "@/lib/domain/types";
import { journeyTitle } from "@/lib/storage/journeys";

const SORTS: Array<{ key: SortKey; label: string }> = [
  { key: "recommended", label: "Least disrupted" },
  { key: "duration", label: "Fastest" },
  { key: "changes", label: "Fewest changes" },
  { key: "walking", label: "Least walking" },
];

/**
 * Asks the Journey Planner for fresh options three ways (least time, fewest
 * changes, least walking) to widen the set of alternatives, then merges them.
 * Each request is cached server-side, so revisiting is cheap.
 */
function Alternatives({ journey }: { journey: SavedJourney }) {
  const title = journeyTitle(journey);
  const [sort, setSort] = useState<SortKey>("recommended");
  const single = useMemo(() => [journey], [journey]);
  const { byJourney } = useSavedJourneyStatuses(single);
  const usualAssessment = byJourney[journey.id]?.assessment;

  const a = useApi<JourneyPlanData>(planUrl(journey.origin, journey.destination, journey.modes, "LeastTime"));
  const b = useApi<JourneyPlanData>(planUrl(journey.origin, journey.destination, journey.modes, "LeastInterchange"));
  const c = useApi<JourneyPlanData>(planUrl(journey.origin, journey.destination, journey.modes, "LeastWalking"));
  const all = [a, b, c];
  const loading = all.every((x) => x.loading);
  const refreshing = all.some((x) => x.refreshing);
  const allFailed = all.every((x) => x.error && !x.data);
  const refresh = () => all.forEach((x) => x.refresh());

  const { options, assessments } = useMemo(() => {
    const opts: RouteOption[] = [];
    const ass: Record<string, RouteAssessment> = {};
    const seen = new Set<string>();
    for (const r of [a.data, b.data, c.data]) {
      if (r?.kind !== "options") continue;
      for (const o of r.options) {
        // Same lines, same departure → same option, whichever preference returned it.
        const sig = `${o.legs.map((l) => `${l.mode}:${l.lineIds.join("/")}`).join(">")}|${o.startTime}`;
        if (seen.has(sig)) continue;
        seen.add(sig);
        opts.push(o);
        ass[o.id] = r.assessments[o.id];
      }
    }
    return { options: opts, assessments: ass };
  }, [a.data, b.data, c.data]);

  const disruptedOnUsual = useMemo(
    () => [...new Set((usualAssessment?.issues ?? []).filter((i) => i.impact !== "possible" && i.lineId).map((i) => i.lineId as string))],
    [usualAssessment],
  );
  const ranked = useMemo(
    () => rankOptions(options, assessments, sort, disruptedOnUsual.length ? disruptedOnUsual : undefined),
    [options, assessments, sort, disruptedOnUsual],
  );
  const lineName = (id: string) =>
    usualAssessment?.issues.find((i) => i.lineId === id)?.lineName ?? id;

  const meta = a.meta ?? b.meta ?? c.meta;
  const firstError = all.find((x) => x.error)?.error ?? null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Alternative routes"
        subtitle={`${title}: ${journey.origin.name} → ${journey.destination.name}`}
        back={{ href: `/journeys/${journey.id}`, label: "Journey details" }}
      />

      {disruptedOnUsual.length > 0 && (
        <div className="card p-4 text-sm">
          <p className="font-semibold">Your usual route is affected on:</p>
          <div className="mt-2 flex flex-wrap gap-1">
            {disruptedOnUsual.map((id) => (
              <LineChip key={id} id={id} name={lineName(id)} />
            ))}
          </div>
          <p className="mt-2 text-ink-soft">Options marked “Avoids” don&apos;t use these lines, according to TfL&apos;s route data.</p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Sort options" className="flex flex-wrap gap-2">
          {SORTS.map((s) => (
            <button
              key={s.key}
              type="button"
              aria-pressed={sort === s.key}
              onClick={() => setSort(s.key)}
              className={`min-h-10 rounded-xl border px-3 text-sm font-semibold ${
                sort === s.key ? "border-brand bg-brand-soft text-brand-strong" : "border-line bg-surface"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <Freshness meta={meta} refreshing={refreshing} onRefresh={refresh} label="Planned" error={firstError} />
      </div>
      <p className="text-xs text-muted">
        Ranked by reported disruption, then TfL&apos;s estimated duration, number of changes and walking time. We don&apos;t predict reliability.
      </p>
      <Warnings warnings={[...new Set(all.flatMap((x) => x.meta?.warnings ?? []))]} />

      {loading && <LoadingList count={3} label="Finding alternative routes" />}
      {allFailed && firstError && <ErrorState error={firstError} onRetry={refresh} context="Alternatives couldn't be loaded." />}
      {!loading && !allFailed && ranked.length === 0 && (
        <EmptyState title="No alternative routes returned" action={<button type="button" className="btn-secondary" onClick={refresh}>Try again</button>}>
          TfL didn&apos;t return other options for this journey right now.{" "}
          <a className="font-semibold text-brand underline" href="https://tfl.gov.uk/plan-a-journey/" target="_blank" rel="noreferrer">
            Check the official TfL journey planner
          </a>
          .
        </EmptyState>
      )}

      <div className="space-y-3">
        {ranked.map((r, i) => (
          <RouteOptionCard
            key={r.option.id}
            option={r.option}
            assessment={r.assessment}
            journeyName={title}
            highlight={i === 0}
            label={
              <span className="flex flex-wrap gap-1.5">
                {i === 0 && <span>Top by “{SORTS.find((s) => s.key === sort)?.label}”</span>}
                {r.isFastest && <span className="rounded bg-brand-soft px-1">Fastest</span>}
                {r.isFewestChanges && <span className="rounded bg-brand-soft px-1">Fewest changes</span>}
                {r.isLeastWalking && <span className="rounded bg-brand-soft px-1">Least walking</span>}
                {disruptedOnUsual.length > 0 && r.avoidsLineIds.length === disruptedOnUsual.length && (
                  <span className="rounded bg-good-bg px-1 text-good">Avoids affected lines</span>
                )}
              </span>
            }
          >
            {r.tradeOffs.length > 0 && (
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-soft" aria-label="Trade-offs">
                {r.tradeOffs.map((t) => (
                  <li key={t}>• {t}</li>
                ))}
              </ul>
            )}
          </RouteOptionCard>
        ))}
      </div>
    </div>
  );
}

export default function AlternativesPage() {
  const { id } = useParams<{ id: string }>();
  const hydrated = useHydrated();
  const journey = useSavedJourneys().find((j) => j.id === id);
  if (!hydrated) return <LoadingList label="Loading journey" />;
  if (!journey) {
    return (
      <EmptyState title="Journey not found" action={<Link href="/journeys" className="btn-primary">Back to journeys</Link>}>
        It may have been deleted, or saved on a different device.
      </EmptyState>
    );
  }
  return <Alternatives journey={journey} />;
}
