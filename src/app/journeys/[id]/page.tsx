"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { EditIcon } from "@/components/icons";
import { RouteSummary } from "@/components/JourneyCard";
import { planUrl } from "@/components/JourneyForm";
import { AssessmentPanel, RouteOptionCard } from "@/components/RouteOption";
import { EmptyState, ErrorState, Freshness, LoadingList, PageHeader, Warnings } from "@/components/states";
import { LevelBadge, LineChip } from "@/components/status";
import { useApi, useHydrated, useSavedJourneys } from "@/lib/client/hooks";
import { useSavedJourneyStatuses } from "@/lib/client/journeyStatus";
import type { JourneyPlanData } from "@/lib/domain/api-types";
import { LEVEL_RANK, modeLabel } from "@/lib/domain/status";
import type { SavedJourney } from "@/lib/domain/types";
import { journeys, journeyTitle, snapshotFromOption } from "@/lib/storage/journeys";
import { dateTime } from "@/lib/ui/format";

function JourneyDetails({ journey }: { journey: SavedJourney }) {
  const title = journeyTitle(journey);
  const single = useMemo(() => [journey], [journey]);
  const { byJourney, status } = useSavedJourneyStatuses(single);
  const usual = byJourney[journey.id];
  const plan = useApi<JourneyPlanData>(planUrl(journey.origin, journey.destination, journey.modes));
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const data = plan.data?.kind === "options" ? plan.data : null;
  const usualKey = journey.usualRoute?.lineIds.join(",");

  const linesUsed = useMemo(() => {
    if (!data) return [];
    const ids = new Set(data.options.flatMap((o) => o.lineIds));
    return data.lineStatuses
      .filter((l) => ids.has(l.lineId))
      .sort((a, b) => LEVEL_RANK[b.worstLevel] - LEVEL_RANK[a.worstLevel]);
  }, [data]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        back={{ href: "/journeys", label: "Journeys" }}
        subtitle={
          <>
            {journey.origin.name} → {journey.destination.name}
            {journey.modes.length > 0 && <span className="block text-xs text-muted">Preferred: {journey.modes.map(modeLabel).join(", ")}</span>}
          </>
        }
        actions={
          <Link href={`/journeys/${journey.id}/edit`} className="btn-secondary">
            <EditIcon width={16} height={16} /> Edit
          </Link>
        }
      />
      {journey.notes && <p className="card p-3 text-sm text-ink-soft">{journey.notes}</p>}

      <section className="card space-y-3 p-4 sm:p-5" aria-labelledby="usual-heading">
        <h2 id="usual-heading" className="section-title">
          Your usual route
        </h2>
        {journey.usualRoute ? (
          <>
            <RouteSummary journey={journey} />
            {usual?.assessment ? (
              <AssessmentPanel assessment={usual.assessment} journeyName={title}>
                {usual.assessment.impact !== "good" && usual.assessment.impact !== "unknown" && (
                  <Link href={`/journeys/${journey.id}/alternatives`} className="btn-primary">
                    Compare alternative routes
                  </Link>
                )}
              </AssessmentPanel>
            ) : status.error ? (
              <ErrorState error={status.error} onRetry={status.refresh} compact context="Line status couldn't be checked." />
            ) : (
              <LoadingList count={1} label="Checking line status" />
            )}
            <Freshness meta={status.meta} refreshing={status.refreshing} onRefresh={status.refresh} label="Status checked" error={status.error} />
            {journey.routeSnapshotAt && (
              <p className="text-xs text-muted">Usual route chosen {dateTime(journey.routeSnapshotAt)}. You can change it below.</p>
            )}
          </>
        ) : (
          <p className="text-sm text-ink-soft">
            No usual route saved yet. Choose one of the current options below and we&apos;ll monitor its lines on your dashboard.
          </p>
        )}
      </section>

      <section className="space-y-3" aria-labelledby="options-heading" aria-busy={plan.loading || plan.refreshing}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="options-heading" className="section-title">
            Current journey options
          </h2>
          <Freshness meta={plan.meta} refreshing={plan.refreshing} onRefresh={plan.refresh} label="Planned" error={plan.error} />
        </div>
        <Warnings warnings={plan.meta?.warnings} />
        {savedNotice && (
          <p role="status" className="rounded-xl bg-good-bg px-3 py-2 text-sm font-semibold text-good">
            {savedNotice}
          </p>
        )}
        {plan.loading && <LoadingList count={2} label="Loading journey options from TfL" />}
        {plan.error && !plan.data && <ErrorState error={plan.error} onRetry={plan.refresh} context="Live journey options couldn't be loaded." />}
        {plan.data?.kind === "ambiguous" && (
          <EmptyState title="TfL couldn't identify one of these places" action={<Link href={`/journeys/${journey.id}/edit`} className="btn-primary">Edit journey</Link>}>
            Edit the journey and choose the start or destination again from the suggestions.
          </EmptyState>
        )}
        {data && data.options.length === 0 && (
          <EmptyState title="No routes returned right now" action={<button type="button" className="btn-secondary" onClick={plan.refresh}>Try again</button>}>
            TfL didn&apos;t return any journey options for this trip at the moment. Services may not be running at this time.{" "}
            <a className="font-semibold text-brand underline" href="https://tfl.gov.uk/plan-a-journey/" target="_blank" rel="noreferrer">
              Check on the TfL website
            </a>
            .
          </EmptyState>
        )}
        {data?.options.map((o, i) => {
          const isUsual = usualKey !== undefined && o.lineIds.join(",") === usualKey;
          return (
            <RouteOptionCard
              key={o.id}
              option={o}
              assessment={data.assessments[o.id]}
              highlight={isUsual}
              journeyName={title}
              label={isUsual ? "Matches your usual route" : i === 0 ? "First option returned by TfL" : `Option ${i + 1}`}
            >
              {!isUsual && (
                <button
                  type="button"
                  className="btn-ghost min-h-9 px-2 text-xs"
                  onClick={() => {
                    journeys.update(journey.id, {
                      usualRoute: snapshotFromOption(o),
                      otherRoutes: data.options.filter((x) => x.id !== o.id).slice(0, 3).map(snapshotFromOption),
                    });
                    setSavedNotice("Usual route updated.");
                  }}
                >
                  Set as my usual route
                </button>
              )}
            </RouteOptionCard>
          );
        })}
        {data && data.options.length > 1 && (
          <Link href={`/journeys/${journey.id}/alternatives`} className="btn-secondary">
            Compare options side by side
          </Link>
        )}
      </section>

      {linesUsed.length > 0 && (
        <section className="card p-4 sm:p-5" aria-labelledby="lines-heading">
          <h2 id="lines-heading" className="section-title mb-1">
            Status of lines on these routes
          </h2>
          <p className="mb-3 text-xs text-muted">General line status from TfL. An alert here doesn&apos;t necessarily affect the part of the line you use.</p>
          <ul className="divide-y divide-line">
            {linesUsed.map((l) => (
              <li key={l.lineId} className="py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <LineChip id={l.lineId} name={l.lineName} mode={l.modeName} />
                  {l.statuses.map((s, k) => (
                    <LevelBadge key={k} level={s.level} text={s.description} />
                  ))}
                </div>
                {l.statuses
                  .filter((s) => s.reason)
                  .map((s, k) => (
                    <p key={k} className="mt-1 text-sm text-ink-soft">
                      {s.reason}
                    </p>
                  ))}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default function JourneyPage() {
  const { id } = useParams<{ id: string }>();
  const hydrated = useHydrated();
  const journey = useSavedJourneys().find((j) => j.id === id);
  if (!hydrated) return <LoadingList label="Loading journey" />;
  if (!journey) {
    return (
      <EmptyState title="Journey not found" action={<Link href="/journeys" className="btn-primary">Back to journeys</Link>}>
        It may have been deleted, or saved on a different device. Saved journeys don&apos;t sync between devices.
      </EmptyState>
    );
  }
  return <JourneyDetails journey={journey} />;
}
