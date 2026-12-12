"use client";

import Link from "next/link";
import { useEffect } from "react";
import { EmptyState, LoadingList, PageHeader } from "@/components/states";
import { ImpactBadge } from "@/components/status";
import { useHydrated, useNow, useStore } from "@/lib/client/hooks";
import { alertState, settings } from "@/lib/storage/prefs";
import { relativeTime } from "@/lib/ui/format";

export default function AlertsPage() {
  const hydrated = useHydrated();
  const state = useStore(alertState);
  const prefs = useStore(settings);
  const now = useNow(30_000);

  // Mark everything read once the alert centre has been shown.
  useEffect(() => {
    if (!hydrated) return;
    const s = alertState.get();
    if (s.alerts.some((a) => !a.read)) {
      const t = setTimeout(() => alertState.set({ ...s, alerts: s.alerts.map((a) => ({ ...a, read: true })) }), 1500);
      return () => clearTimeout(t);
    }
  }, [hydrated, state.alerts.length]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Alerts"
        subtitle="Changes to your saved journeys, checked each time you open the app. Alerts are deduplicated, so an unchanged incident won't repeat."
        actions={
          state.alerts.length > 0 ? (
            <button type="button" className="btn-secondary" onClick={() => alertState.set({ ...alertState.get(), alerts: [] })}>
              Clear all
            </button>
          ) : null
        }
      />
      {hydrated && !prefs.alerts.enabled && (
        <p className="card p-3 text-sm">
          In-app alerts are turned off. <Link href="/settings" className="font-semibold text-brand underline">Turn them on in Settings</Link>.
        </p>
      )}
      {!hydrated ? (
        <LoadingList count={2} label="Loading alerts" />
      ) : state.alerts.length === 0 ? (
        <EmptyState title="No alerts">
          When one of your saved journeys becomes affected, gets worse, or improves, you&apos;ll see it here. Push notifications aren&apos;t
          available yet.
        </EmptyState>
      ) : (
        <ul className="space-y-2">
          {state.alerts.map((a) => (
            <li key={a.id} className={`card p-4 ${a.read ? "" : "border-brand"}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {!a.read && <span className="sr-only">Unread: </span>}
                    {a.title}
                  </p>
                  <p className="mt-1 text-sm text-ink-soft">{a.body}</p>
                </div>
                <ImpactBadge impact={a.impact} size="sm" />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-muted">
                <span>{relativeTime(a.createdAt, now)}</span>
                <Link href={`/journeys/${a.journeyId}`} className="font-semibold text-brand hover:underline">
                  View journey
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
