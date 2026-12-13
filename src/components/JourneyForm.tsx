"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useApi, useStore } from "@/lib/client/hooks";
import type { JourneyPlanData } from "@/lib/domain/api-types";
import { modeLabel } from "@/lib/domain/status";
import type { JourneySchedule, Location, SavedJourney } from "@/lib/domain/types";
import { journeys, snapshotFromOption, validateInput } from "@/lib/storage/journeys";
import { settings } from "@/lib/storage/prefs";
import { SwapIcon } from "./icons";
import { LocationSearch } from "./LocationSearch";
import { RouteOptionCard } from "./RouteOption";
import { ErrorState, Freshness, LoadingList, Warnings } from "./states";

export const MODE_CHOICES = ["tube", "bus", "overground", "elizabeth-line", "dlr", "tram", "national-rail", "river-bus", "cable-car"];

export function planUrl(from: Location, to: Location, modes: string[], pref?: string, at?: { date: string; time: string }) {
  const p = new URLSearchParams({ from: from.plannerId, to: to.plannerId });
  if (modes.length) p.set("modes", modes.join(","));
  if (pref) p.set("pref", pref);
  if (at) {
    p.set("date", at.date);
    p.set("time", at.time);
  }
  return `/api/journey?${p.toString()}`;
}

export function ModePicker({ value, onChange, legend }: { value: string[]; onChange: (m: string[]) => void; legend: string }) {
  return (
    <fieldset>
      <legend className="label">{legend}</legend>
      <p className="mb-2 text-xs text-muted">Leave all unticked to let TfL choose from every mode.</p>
      <div className="flex flex-wrap gap-2">
        {MODE_CHOICES.map((m) => {
          const checked = value.includes(m);
          return (
            <label
              key={m}
              className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm font-semibold ${
                checked ? "border-brand bg-brand-soft text-brand-strong" : "border-line bg-surface"
              }`}
            >
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--color-brand)]"
                checked={checked}
                onChange={() => onChange(checked ? value.filter((x) => x !== m) : [...value, m])}
              />
              {modeLabel(m)}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function ScheduleFields({
  enabled,
  onEnabled,
  days,
  onDays,
  time,
  onTime,
}: {
  enabled: boolean;
  onEnabled: (v: boolean) => void;
  days: number[];
  onDays: (d: number[]) => void;
  time: string;
  onTime: (t: string) => void;
}) {
  return (
    <fieldset className="space-y-3">
      <legend className="label">When do you usually travel? <span className="font-normal text-muted">(optional)</span></legend>
      <p className="-mt-1 text-xs text-muted">
        We&apos;ll put this journey first with live departures when it&apos;s coming up, and warn you about planned works that overlap it.
      </p>
      <label className="flex min-h-10 items-center gap-2 text-sm font-semibold">
        <input type="checkbox" className="h-5 w-5 accent-[var(--color-brand)]" checked={enabled} onChange={(e) => onEnabled(e.target.checked)} />
        I make this journey at a regular time
      </label>
      {enabled && (
        <>
          <div role="group" aria-label="Days" className="flex flex-wrap gap-1.5">
            {DAY_LABELS.map((label, i) => {
              const d = i + 1;
              const on = days.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onDays(on ? days.filter((x) => x !== d) : [...days, d].sort())}
                  className={`min-h-10 min-w-12 rounded-xl border px-2 text-sm font-semibold ${on ? "border-brand bg-brand-soft text-brand-strong" : "border-line bg-surface"}`}
                >
                  {label}
                </button>
              );
            })}
            <button type="button" className="btn-ghost min-h-10 px-2 text-xs" onClick={() => onDays([1, 2, 3, 4, 5])}>
              Weekdays
            </button>
          </div>
          <div>
            <label htmlFor="journey-time" className="label">
              Usual departure time
            </label>
            <input id="journey-time" type="time" className="input w-40" value={time} onChange={(e) => onTime(e.target.value)} />
          </div>
        </>
      )}
    </fieldset>
  );
}

export function JourneyForm({ existing }: { existing?: SavedJourney }) {
  const router = useRouter();
  const prefs = useStore(settings);
  const [origin, setOrigin] = useState<Location | null>(existing?.origin ?? null);
  const [destination, setDestination] = useState<Location | null>(existing?.destination ?? null);
  const [modes, setModes] = useState<string[]>(existing?.modes ?? prefs.defaultModes);
  const [name, setName] = useState(existing?.name ?? "");
  const [notes, setNotes] = useState(existing?.notes ?? "");
  const [pinned, setPinned] = useState(existing?.pinned ?? false);
  const [scheduleOn, setScheduleOn] = useState(Boolean(existing?.schedule));
  const [days, setDays] = useState<number[]>(existing?.schedule?.days ?? [1, 2, 3, 4, 5]);
  const [time, setTime] = useState(existing?.schedule?.time ?? "08:30");
  const [chosenOptionId, setChosenOptionId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [showModes, setShowModes] = useState((existing?.modes.length ?? prefs.defaultModes.length) > 0);

  const sameEndpoints = origin && destination && origin.plannerId === destination.plannerId;
  const url = origin && destination && !sameEndpoints ? planUrl(origin, destination, modes) : null;
  const plan = useApi<JourneyPlanData>(url);

  const options = plan.data?.kind === "options" ? plan.data.options : [];
  // When editing, preselect the option that matches the saved usual route, if TfL returned it again.
  const savedLines = existing?.usualRoute?.lineIds.join(",");
  const matchingSaved = savedLines !== undefined ? options.find((o) => o.lineIds.join(",") === savedLines) : undefined;
  const selectedId =
    chosenOptionId && options.some((o) => o.id === chosenOptionId) ? chosenOptionId : (matchingSaved ?? options[0])?.id;
  const selected = options.find((o) => o.id === selectedId);
  const isEdit = Boolean(existing);

  const endpointsChanged =
    !existing ||
    existing.origin.plannerId !== origin?.plannerId ||
    existing.destination.plannerId !== destination?.plannerId;

  const otherSnapshots = useMemo(
    () => options.filter((o) => o.id !== selectedId).slice(0, 3).map(snapshotFromOption),
    [options, selectedId],
  );

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!origin || !destination) {
      setFormError(!origin ? "Choose a starting point from the suggestions." : "Choose a destination from the suggestions.");
      return;
    }
    let schedule: JourneySchedule | null = null;
    if (scheduleOn) {
      if (days.length === 0 || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
        setFormError("Choose at least one day and a time, or untick the regular time option.");
        return;
      }
      schedule = { days, time };
    }
    const input = { origin, destination, name, notes, modes, pinned, schedule };
    const err = validateInput(input);
    if (err) {
      setFormError(err);
      return;
    }
    const routePatch = selected
      ? { usualRoute: snapshotFromOption(selected), otherRoutes: otherSnapshots }
      : endpointsChanged
        ? { usualRoute: undefined, otherRoutes: undefined }
        : {};
    try {
      if (existing) {
        journeys.update(existing.id, { ...input, ...routePatch });
        router.push(`/journeys/${existing.id}`);
      } else {
        const id = journeys.add({ ...input, ...routePatch });
        router.push(`/journeys/${id}`);
      }
    } catch (e2) {
      setFormError((e2 as Error).message);
    }
  };

  const ambiguous = plan.data?.kind === "ambiguous" ? plan.data : null;

  return (
    <form onSubmit={save} className="space-y-6" noValidate>
      <section className="card space-y-4 p-4 sm:p-5" aria-labelledby="where-heading">
        <h2 id="where-heading" className="section-title">
          1. Where are you going?
        </h2>
        <LocationSearch label="From" value={origin} onChange={setOrigin} allowCurrentLocation autoFocus={!existing} />
        <div className="flex justify-center">
          <button
            type="button"
            className="btn-ghost min-h-9 text-xs"
            onClick={() => {
              setOrigin(destination);
              setDestination(origin);
            }}
            disabled={!origin && !destination}
          >
            <SwapIcon width={16} height={16} /> Swap
          </button>
        </div>
        <LocationSearch label="To" value={destination} onChange={setDestination} />
        {sameEndpoints && <p className="text-sm font-semibold text-suspended">Start and destination must be different.</p>}

        <div>
          <button type="button" className="text-sm font-semibold text-brand hover:underline" aria-expanded={showModes} onClick={() => setShowModes((s) => !s)}>
            {showModes ? "Hide" : "Choose"} preferred modes {modes.length > 0 && `(${modes.length} selected)`}
          </button>
          {showModes && (
            <div className="mt-3">
              <ModePicker legend="Preferred ways to travel" value={modes} onChange={setModes} />
            </div>
          )}
        </div>
      </section>

      {url && (
        <section className="space-y-3" aria-labelledby="preview-heading" aria-busy={plan.loading || plan.refreshing}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="preview-heading" className="section-title">
              2. Which route do you usually take?
            </h2>
            <Freshness meta={plan.meta} refreshing={plan.refreshing} onRefresh={plan.refresh} label="Planned" error={plan.error} />
          </div>
          {plan.loading && <LoadingList count={2} label="Loading route options from TfL" />}
          {plan.error && !plan.data && (
            <ErrorState
              error={plan.error}
              onRetry={plan.refresh}
              context="Live route options couldn't be loaded. You can still save this journey and retry live details later."
            />
          )}
          <Warnings warnings={plan.meta?.warnings} />
          {ambiguous && (
            <div className="card space-y-3 p-4" role="alert">
              <p className="font-semibold">TfL found more than one place with that name. Which did you mean?</p>
              {(["from", "to"] as const).map((side) =>
                ambiguous[side] ? (
                  <div key={side}>
                    <p className="label">{side === "from" ? "Starting point" : "Destination"}</p>
                    <div className="flex flex-col gap-2">
                      {ambiguous[side]!.map((c) => (
                        <button
                          key={c.location.plannerId}
                          type="button"
                          className="btn-secondary justify-start text-left"
                          onClick={() => (side === "from" ? setOrigin(c.location) : setDestination(c.location))}
                        >
                          {c.location.name}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null,
              )}
            </div>
          )}
          {plan.data?.kind === "options" && options.length === 0 && (
            <p className="card p-4 text-sm">
              TfL didn&apos;t return any routes for this pair at the moment. You can still save the journey and check again later.
            </p>
          )}
          {options.length > 0 && (
            <div role="radiogroup" aria-label="Usual route" className="space-y-3">
              {options.map((o, i) => (
                <div key={o.id} className="flex gap-3">
                  <input
                    type="radio"
                    name="usual-route"
                    className="mt-5 h-5 w-5 shrink-0 accent-[var(--color-brand)]"
                    aria-label={`Route option ${i + 1}`}
                    checked={o.id === selectedId}
                    onChange={() => setChosenOptionId(o.id)}
                  />
                  <div className="min-w-0 flex-1">
                    <RouteOptionCard
                      option={o}
                      assessment={plan.data?.kind === "options" ? plan.data.assessments[o.id] : undefined}
                      highlight={o.id === selectedId}
                      label={o.id === selectedId ? "Your usual route" : `Option ${i + 1}`}
                    />
                  </div>
                </div>
              ))}
              <p className="text-xs text-muted">
                We&apos;ll check the lines on your usual route against live TfL status on your dashboard. Times shown are TfL&apos;s current
                estimates and will differ when you travel.
              </p>
            </div>
          )}
        </section>
      )}

      <section className="card space-y-4 p-4 sm:p-5" aria-labelledby="details-heading">
        <h2 id="details-heading" className="section-title">
          {url ? "3." : "2."} Name it and set your usual time
        </h2>
        <div>
          <label htmlFor="journey-name" className="label">
            Name <span className="font-normal text-muted">(optional)</span>
          </label>
          <input id="journey-name" className="input" maxLength={80} placeholder="e.g. Home to Work" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label htmlFor="journey-notes" className="label">
            Notes <span className="font-normal text-muted">(optional)</span>
          </label>
          <textarea id="journey-notes" className="input min-h-20 py-2" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <ScheduleFields enabled={scheduleOn} onEnabled={setScheduleOn} days={days} onDays={setDays} time={time} onTime={setTime} />
        <label className="flex min-h-10 items-center gap-2 text-sm font-semibold">
          <input type="checkbox" className="h-5 w-5 accent-[var(--color-brand)]" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
          Pin to the top of my list
        </label>
      </section>

      {formError && (
        <p role="alert" className="font-semibold text-suspended">
          {formError}
        </p>
      )}
      {url && !selected && !plan.loading && (
        <p className="text-sm text-ink-soft">
          {isEdit && !endpointsChanged
            ? "Your previously saved route will be kept."
            : "This journey will be saved without a usual route. Open it later to load live options."}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn-primary" disabled={!origin || !destination || Boolean(sameEndpoints)}>
          {isEdit ? "Save changes" : "Save journey"}
        </button>
        <button type="button" className="btn-secondary" onClick={() => router.back()}>
          Cancel
        </button>
      </div>
      <p className="text-xs text-muted">Saved on this device only. Nothing is sent to a server except the searches needed to plan routes.</p>
    </form>
  );
}
