"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ModePicker } from "@/components/JourneyForm";
import { PageHeader } from "@/components/states";
import { useApi, useHydrated, useStore } from "@/lib/client/hooks";
import type { HealthData } from "@/lib/domain/api-types";
import { journeys } from "@/lib/storage/journeys";
import { alertState, favouriteStops, settings } from "@/lib/storage/prefs";

function Toggle({ label, description, checked, onChange, disabled }: { label: string; description?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`flex items-start justify-between gap-4 py-3 ${disabled ? "opacity-50" : ""}`}>
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {description && <span className="block text-xs text-muted">{description}</span>}
      </span>
      <input type="checkbox" role="switch" className="mt-1 h-5 w-5 shrink-0 accent-[var(--color-brand)]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export default function SettingsPage() {
  const hydrated = useHydrated();
  const s = useStore(settings);
  const health = useApi<HealthData>("/api/health");
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const setAlerts = (patch: Partial<typeof s.alerts>) => settings.set((p) => ({ ...p, alerts: { ...p.alerts, ...patch } }));

  const exportData = () => {
    const blob = new Blob(
      [JSON.stringify({ exportedAt: new Date().toISOString(), journeys: journeys.store.get(), favouriteStops: favouriteStops.get(), settings: settings.get() }, null, 2)],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "london-travel-companion-data.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader title="Settings" />

      <section className="card p-4 sm:p-5" aria-labelledby="planning-heading">
        <h2 id="planning-heading" className="section-title mb-3">
          Journey planning
        </h2>
        {hydrated && (
          <ModePicker legend="Default modes for new journeys" value={s.defaultModes} onChange={(m) => settings.set((p) => ({ ...p, defaultModes: m }))} />
        )}
      </section>

      <section className="card p-4 sm:p-5" aria-labelledby="alerts-heading">
        <h2 id="alerts-heading" className="section-title">
          Alerts
        </h2>
        <p className="mt-1 text-sm text-ink-soft">
          Alerts appear in the app&apos;s alert centre when your saved journeys are checked. Push notifications to your phone aren&apos;t
          available in this version.
        </p>
        {hydrated && (
          <div className="mt-2 divide-y divide-line">
            <Toggle label="In-app alerts" checked={s.alerts.enabled} onChange={(v) => setAlerts({ enabled: v })} />
            <Toggle label="A journey becomes affected" description="Minor disruption reported on your usual route" checked={s.alerts.onAffected} disabled={!s.alerts.enabled} onChange={(v) => setAlerts({ onAffected: v })} />
            <Toggle label="Major disruption or suspension" checked={s.alerts.onMajor} disabled={!s.alerts.enabled} onChange={(v) => setAlerts({ onMajor: v })} />
            <Toggle label="Service improves" description="A previously affected journey returns to a better status" checked={s.alerts.onImproved} disabled={!s.alerts.enabled} onChange={(v) => setAlerts({ onImproved: v })} />
          </div>
        )}
      </section>

      <section className="card space-y-3 p-4 sm:p-5" aria-labelledby="data-heading">
        <h2 id="data-heading" className="section-title">
          Your data
        </h2>
        <p className="text-sm text-ink-soft">
          Saved journeys, favourite stops and settings are stored in this browser only. There&apos;s no account, nothing syncs between
          devices, and clearing your browser data removes them. Searches and route requests are sent to this app&apos;s server to query
          TfL; locations are not logged.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={exportData}>
            Download my data
          </button>
          <button type="button" className="btn-danger" onClick={() => setConfirm(true)}>
            Delete all my data
          </button>
        </div>
        {done && <p role="status" className="text-sm font-semibold text-good">{done}</p>}
      </section>

      <section className="card space-y-2 p-4 text-sm sm:p-5" aria-labelledby="about-heading">
        <h2 id="about-heading" className="section-title">
          About
        </h2>
        <p>London Travel Companion is an independent app using TfL Open Data. It is not affiliated with or endorsed by Transport for London.</p>
        <p className="text-ink-soft">
          Powered by TfL Open Data. Contains OS data © Crown copyright and database rights. Status and journey information is provided by
          TfL and may not reflect every change on the network. For official information see{" "}
          <a className="font-semibold text-brand underline" href="https://tfl.gov.uk/" target="_blank" rel="noreferrer">
            tfl.gov.uk
          </a>
          .
        </p>
        {health.data && (
          <ul className="mt-2 space-y-1 rounded-xl bg-canvas p-3 text-xs text-ink-soft" aria-label="Data connection">
            <li>Data source: {health.data.demoMode ? "Demo data (not live)" : "Live TfL Unified API"}</li>
            {!health.data.demoMode && (
              <li>
                TfL API key: {health.data.hasAppKey ? "configured" : "not configured — using TfL's small anonymous quota. Add TFL_APP_KEY on the server."}
              </li>
            )}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={confirm}
        title="Delete all your data?"
        body="This removes all saved journeys, favourite stops, alerts and settings from this browser. This can't be undone."
        confirmLabel="Delete everything"
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          journeys.clear();
          favouriteStops.clear();
          settings.clear();
          alertState.clear();
          setConfirm(false);
          setDone("All data on this device has been deleted.");
        }}
      />
    </div>
  );
}
