"use client";

import Link from "next/link";
import { JourneyCard } from "@/components/JourneyCard";
import { CompassIcon, PlusIcon, PulseIcon, RouteIcon, GearIcon } from "@/components/icons";
import { NetworkSummary } from "@/components/NetworkSummary";
import { EmptyState, Freshness, LoadingList } from "@/components/states";
import { useHydrated, useSavedJourneys } from "@/lib/client/hooks";
import { useSavedJourneyStatuses } from "@/lib/client/journeyStatus";
import { IMPACT_RANK } from "@/lib/domain/status";

function greeting(): string {
  const h = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Europe/London" }).format(new Date()),
  );
  if (h < 5) return "Travelling late?";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export default function HomePage() {
  const hydrated = useHydrated();
  const list = useSavedJourneys();
  const { byJourney, status } = useSavedJourneyStatuses(list);

  // Journeys whose usual time is coming up go first.
  const ordered = [...list].sort(
    (a, b) => (byJourney[a.id]?.upNextAt?.getTime() ?? Infinity) - (byJourney[b.id]?.upNextAt?.getTime() ?? Infinity),
  );

  const affected = list.filter((j) => {
    const a = byJourney[j.id]?.assessment;
    return a && IMPACT_RANK[a.impact] >= IMPACT_RANK.minor;
  });

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold text-muted" suppressHydrationWarning>
          {hydrated ? greeting() : " "}
        </p>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Your London travel today</h1>
      </header>

      <NetworkSummary />

      <section aria-labelledby="journeys-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="journeys-heading" className="section-title">
            Your frequent journeys
          </h2>
          <Link href="/journeys/new" className="btn-primary">
            <PlusIcon width={18} height={18} /> Add journey
          </Link>
        </div>

        {!hydrated ? (
          <LoadingList count={2} label="Loading your journeys" />
        ) : list.length === 0 ? (
          <EmptyState
            title="Save the journeys you make most"
            action={
              <Link href="/journeys/new" className="btn-primary">
                <PlusIcon width={18} height={18} /> Add your first journey
              </Link>
            }
          >
            <p>
              Add trips like home to work and this dashboard will check them against live TfL status every time you open
              it, tell you if they&apos;re affected and why, and help you find alternatives.
            </p>
            <p className="mt-2 text-xs text-muted">Journeys are saved on this device only.</p>
          </EmptyState>
        ) : (
          <>
            {status.meta && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold" aria-live="polite">
                  {affected.length === 0
                    ? "None of your journeys has a reported disruption right now."
                    : `${affected.length} of your journeys ${affected.length === 1 ? "is" : "are"} affected.`}
                </p>
                <Freshness meta={status.meta} refreshing={status.refreshing} onRefresh={status.refresh} label="Checked" error={status.error} />
              </div>
            )}
            <div className="grid gap-3 lg:grid-cols-2">
              {ordered.map((j) => (
                <JourneyCard key={j.id} journey={j} status={byJourney[j.id]} loading={status.loading} />
              ))}
            </div>
          </>
        )}
      </section>

      <section aria-labelledby="quick-heading">
        <h2 id="quick-heading" className="section-title mb-3">
          Quick access
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { href: "/journeys/new", label: "Plan & save a journey", Icon: RouteIcon },
            { href: "/explore", label: "Live arrivals", Icon: CompassIcon },
            { href: "/network", label: "Network status", Icon: PulseIcon },
            { href: "/settings", label: "Settings", Icon: GearIcon },
          ].map(({ href, label, Icon }) => (
            <Link key={href} href={href} className="card flex min-h-20 flex-col justify-between gap-2 p-3 text-sm font-semibold hover:border-brand">
              <Icon className="text-brand" />
              {label}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
