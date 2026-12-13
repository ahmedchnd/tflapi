import { IMPACT_LABEL, LEVEL_LABEL } from "@/lib/domain/status";
import type { JourneyImpact, MatchConfidence, StatusLevel } from "@/lib/domain/types";
import { lineColour } from "@/lib/ui/lines";
import { StatusGlyph } from "./icons";

const IMPACT_STYLES: Record<JourneyImpact, string> = {
  good: "bg-good-bg text-good",
  possible: "bg-possible-bg text-possible",
  minor: "bg-minor-bg text-minor",
  major: "bg-major-bg text-major",
  suspended: "bg-suspended-bg text-suspended",
  unknown: "bg-unknown-bg text-unknown",
};

const LEVEL_TO_IMPACT: Record<StatusLevel, JourneyImpact> = {
  good: "good",
  info: "possible",
  minor: "minor",
  major: "major",
  suspended: "suspended",
  unknown: "unknown",
};

export function ImpactBadge({ impact, label, size = "md" }: { impact: JourneyImpact; label?: string; size?: "sm" | "md" }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full font-semibold ${IMPACT_STYLES[impact]} ${
        size === "sm" ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-sm"
      }`}
    >
      <StatusGlyph kind={impact} width={size === "sm" ? 14 : 16} height={size === "sm" ? 14 : 16} />
      {label ?? IMPACT_LABEL[impact]}
    </span>
  );
}

/** Badge for a raw TfL line status. Shows TfL's own wording. */
export function LevelBadge({ level, text, size = "sm" }: { level: StatusLevel; text?: string; size?: "sm" | "md" }) {
  const impact = LEVEL_TO_IMPACT[level];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full font-semibold ${IMPACT_STYLES[impact]} ${
        size === "sm" ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-sm"
      }`}
    >
      <StatusGlyph kind={level === "info" ? "info" : impact} width={14} height={14} />
      {text ?? LEVEL_LABEL[level]}
    </span>
  );
}

export function ConfidenceTag({ confidence }: { confidence: MatchConfidence }) {
  const text = {
    confirmed: "Confirmed on this route",
    "line-wide": "Reported for the whole line",
    uncertain: "May not affect this route",
  }[confidence];
  return (
    <span className="inline-flex items-center rounded-md border border-line bg-canvas px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">
      {text}
    </span>
  );
}

export function LineChip({ id, name, mode }: { id?: string; name: string; mode?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-canvas px-1.5 py-0.5 text-xs font-semibold text-ink">
      <span aria-hidden className="h-3 w-1.5 rounded-sm" style={{ background: lineColour(id, mode) }} />
      {name}
    </span>
  );
}

/** Pulsing red "LIVE" marker for an issue TfL reports as happening right now. Motion stops under prefers-reduced-motion. */
export function LiveDot({ label = "Live" }: { label?: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-suspended" title="Happening now, according to TfL">
      <span aria-hidden className="relative flex h-2.5 w-2.5">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-suspended opacity-60" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-suspended" />
      </span>
      {label}
      <span className="sr-only">: happening now</span>
    </span>
  );
}
