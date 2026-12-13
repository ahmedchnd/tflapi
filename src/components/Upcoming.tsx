"use client";

import { lineLabel } from "@/lib/domain/status";
import { describeTrip } from "@/lib/domain/schedule";
import type { UpcomingImpact } from "@/lib/domain/upcoming";
import { dateTime } from "@/lib/ui/format";
import { ConfidenceTag, LevelBadge } from "./status";

function when(u: UpcomingImpact): string {
  const p = u.periods[0];
  if (!p) return "Date not given";
  const from = dateTime(p.from);
  const to = dateTime(p.to);
  const more = u.periods.length > 1 ? ` (+${u.periods.length - 1} more)` : "";
  return `${from ?? "?"}${to ? ` – ${to}` : ""}${more}`;
}

function lines(u: UpcomingImpact): string {
  const names = u.lineNames.map((n) => lineLabel(n, u.issue.mode));
  return names.length <= 2 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** One-line summary for journey cards. */
export function UpcomingSummary({ items, hasSchedule }: { items: UpcomingImpact[]; hasSchedule: boolean }) {
  if (items.length === 0) return null;
  const top = items[0];
  const hits = top.affectedTrips.length;
  return (
    <p className="rounded-lg bg-possible-bg/60 px-2.5 py-1.5 text-xs text-possible">
      <strong>Coming up:</strong> {top.issue.statusDescription} on the {lines(top)}, {when(top)}.
      {hasSchedule && hits > 0 && <> Overlaps your trip {describeTrip(new Date(top.affectedTrips[0]))}{hits > 1 ? ` and ${hits - 1} more` : ""}.</>}
      {items.length > 1 && ` +${items.length - 1} more planned change${items.length > 2 ? "s" : ""}.`}
    </p>
  );
}

/** Full list for journey details. */
export function UpcomingList({ items, hasSchedule }: { items: UpcomingImpact[]; hasSchedule: boolean }) {
  if (items.length === 0) {
    return <p className="text-sm text-ink-soft">No planned works or announced events found on this route&apos;s lines in the next 7 days.</p>;
  }
  return (
    <ul className="space-y-2">
      {items.map((u) => (
        <li key={u.key} className="rounded-xl border border-line bg-canvas/60 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <LevelBadge level={u.issue.level} text={u.issue.statusDescription} />
            <ConfidenceTag confidence={u.issue.confidence} />
            <span className="text-xs font-semibold text-ink-soft">{lines(u)}</span>
          </div>
          <p className="mt-1.5 text-sm font-semibold">{when(u)}</p>
          {hasSchedule && (
            <p className={`text-sm ${u.affectedTrips.length ? "font-semibold text-major" : "text-ink-soft"}`}>
              {u.affectedTrips.length
                ? `Overlaps your usual trip${u.affectedTrips.length > 1 ? "s" : ""}: ${u.affectedTrips.map((t) => describeTrip(new Date(t))).join(", ")}`
                : "Doesn't overlap your usual trip times."}
            </p>
          )}
          <p className="mt-1 text-sm text-ink-soft">{u.issue.explanation}</p>
          {u.issue.reason && <blockquote className="mt-1.5 border-l-2 border-line pl-2 text-sm text-ink-soft">{u.issue.reason}</blockquote>}
        </li>
      ))}
    </ul>
  );
}
