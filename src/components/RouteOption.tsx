"use client";

import type { ReactNode } from "react";
import { modeLabel } from "@/lib/domain/status";
import type { MatchedIssue, RouteAssessment, RouteOption } from "@/lib/domain/types";
import { dateTime, minutes, pence, plannerClock, shortStopName } from "@/lib/ui/format";
import { WalkIcon } from "./icons";
import { ConfidenceTag, ImpactBadge, LevelBadge, LineChip } from "./status";

export function IssueCard({ issue, journeyName }: { issue: MatchedIssue; journeyName?: string }) {
  const from = dateTime(issue.validFrom);
  const to = dateTime(issue.validTo);
  return (
    <div className="rounded-xl border border-line bg-canvas/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <LineChip id={issue.lineId} name={issue.lineName} mode={issue.mode} />
        <LevelBadge level={issue.level} text={issue.statusDescription} />
        <ConfidenceTag confidence={issue.confidence} />
      </div>
      <p className="mt-2 text-sm text-ink">{issue.explanation}</p>
      {issue.reason && (
        <blockquote className="mt-2 border-l-2 border-line pl-2 text-sm text-ink-soft">
          <span className="sr-only">TfL says: </span>
          {issue.reason}
        </blockquote>
      )}
      <p className="mt-1.5 text-xs text-muted">
        Source: {issue.source === "journey-planner" ? "TfL Journey Planner" : "TfL line status"}
        {from && ` · from ${from}`}
        {to && ` until ${to}`}
        {journeyName && ` · affects ${journeyName}`}
      </p>
    </div>
  );
}

export function AssessmentPanel({
  assessment,
  journeyName,
  children,
  compact,
}: {
  assessment: RouteAssessment;
  journeyName?: string;
  children?: ReactNode;
  /** Hide the badge and collapse alert cards (used inside option cards that already show a badge). */
  compact?: boolean;
}) {
  const cards = assessment.issues.map((i) => <IssueCard key={i.key} issue={i} journeyName={journeyName} />);
  return (
    <div className="space-y-2">
      {!compact && (
        <div className="flex flex-wrap items-center gap-2">
          <ImpactBadge impact={assessment.impact} />
        </div>
      )}
      <p className="text-sm text-ink-soft">{assessment.explanation}</p>
      {compact && cards.length > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold text-brand">
            Why? {cards.length} alert{cards.length === 1 ? "" : "s"} on this route
          </summary>
          <div className="mt-2 space-y-2">{cards}</div>
        </details>
      ) : (
        cards
      )}
      {assessment.notes.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold text-ink-soft">
            {assessment.notes.length} station notice{assessment.notes.length === 1 ? "" : "s"} (information only)
          </summary>
          <ul className="mt-2 space-y-2">
            {assessment.notes.map((n) => (
              <li key={n} className="rounded-lg bg-canvas p-2 text-ink-soft">
                {n}
              </li>
            ))}
          </ul>
        </details>
      )}
      {children}
    </div>
  );
}

export function LegList({ option }: { option: RouteOption }) {
  return (
    <ol className="relative space-y-3 border-l-2 border-line pl-4">
      {option.legs.map((leg, i) => (
        <li key={i} className="relative">
          <span aria-hidden className="absolute -left-[23px] top-1 h-3 w-3 rounded-full border-2 border-white bg-ink-soft" />
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {plannerClock(leg.departureTime) && <span className="font-mono text-xs text-muted">{plannerClock(leg.departureTime)}</span>}
            {leg.isWalking ? (
              <span className="inline-flex items-center gap-1 font-semibold">
                <WalkIcon width={16} height={16} /> Walk
              </span>
            ) : leg.lineIds.length ? (
              leg.lineIds.map((id, k) => <LineChip key={id} id={id} name={leg.lineNames[k] ?? id} mode={leg.mode} />)
            ) : (
              <LineChip name={modeLabel(leg.mode)} mode={leg.mode} />
            )}
            <span className="text-ink-soft">
              {[minutes(leg.durationMinutes), leg.isWalking && leg.distanceMetres ? `${Math.round(leg.distanceMetres)} m` : null]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          <p className="mt-0.5 text-sm">{leg.summary}</p>
          {!leg.isWalking && (
            <p className="text-xs text-muted">
              {shortStopName(leg.from.name)} → {shortStopName(leg.to.name)}
              {leg.directions[0] ? ` · towards ${shortStopName(leg.directions[0])}` : ""}
              {leg.stops.length > 2 ? ` · ${leg.stops.length - 1} stops` : ""}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

export function OptionSummary({ option }: { option: RouteOption }) {
  const start = plannerClock(option.startTime);
  const end = plannerClock(option.arrivalTime);
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span className="text-xl font-bold">{minutes(option.durationMinutes) ?? "Duration not given"}</span>
      {start && end && (
        <span className="text-sm text-ink-soft">
          {start} – {end}
        </span>
      )}
      <span className="text-sm text-ink-soft">
        {option.changes === 0 ? "No changes" : `${option.changes} change${option.changes === 1 ? "" : "s"}`}
      </span>
      {option.walkingMinutes != null && option.walkingMinutes > 0 && (
        <span className="text-sm text-ink-soft">{option.walkingMinutes} min walking</span>
      )}
      {option.farePence != null && <span className="text-sm text-ink-soft">PAYG {pence(option.farePence)}</span>}
    </div>
  );
}

export function RouteOptionCard({
  option,
  assessment,
  label,
  highlight,
  journeyName,
  children,
  defaultOpen,
}: {
  option: RouteOption;
  assessment?: RouteAssessment;
  label?: ReactNode;
  highlight?: boolean;
  journeyName?: string;
  children?: ReactNode;
  defaultOpen?: boolean;
}) {
  return (
    <article className={`card p-4 ${highlight ? "border-brand ring-1 ring-brand/30" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          {label && <div className="mb-1 text-xs font-bold uppercase tracking-wide text-brand">{label}</div>}
          <OptionSummary option={option} />
        </div>
        {assessment && <ImpactBadge impact={assessment.impact} size="sm" />}
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {option.legs
          .filter((l) => !l.isWalking)
          .flatMap((l) => l.lineIds.map((id, k) => <LineChip key={`${id}-${k}`} id={id} name={l.lineNames[k] ?? id} mode={l.mode} />))}
      </div>
      {assessment && assessment.impact !== "good" && (
        <div className="mt-3">
          <AssessmentPanel assessment={assessment} journeyName={journeyName} compact />
        </div>
      )}
      {assessment && assessment.impact === "good" && (
        <p className="mt-2 text-sm text-ink-soft">{assessment.explanation}</p>
      )}
      <details className="mt-3" open={defaultOpen}>
        <summary className="cursor-pointer text-sm font-semibold text-brand">Step-by-step</summary>
        <div className="mt-3 pl-1">
          <LegList option={option} />
        </div>
      </details>
      {children && <div className="mt-3">{children}</div>}
    </article>
  );
}
