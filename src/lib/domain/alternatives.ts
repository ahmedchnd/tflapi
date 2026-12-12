/**
 * Ranking and comparison of journey options.
 *
 * Ranking uses only transparent criteria TfL supplies: reported impact, then
 * duration, then number of changes, then walking time. We make no claim about
 * reliability, and an option is only described as avoiding a line when the
 * returned route data shows it doesn't use that line.
 */
import { disruptedLineIds } from "./matching";
import { IMPACT_RANK } from "./status";
import type { RouteAssessment, RouteOption } from "./types";

export interface RankedOption {
  option: RouteOption;
  assessment: RouteAssessment;
  /** Lines (from the reference set) this option is confirmed not to use. */
  avoidsLineIds: string[];
  tradeOffs: string[];
  isFastest: boolean;
  isFewestChanges: boolean;
  isLeastWalking: boolean;
}

export type SortKey = "recommended" | "duration" | "changes" | "walking";

const NA = Number.POSITIVE_INFINITY;

function compareBy(key: SortKey) {
  return (a: RankedOption, b: RankedOption): number => {
    const dur = (a.option.durationMinutes ?? NA) - (b.option.durationMinutes ?? NA);
    const chg = a.option.changes - b.option.changes;
    const walk = (a.option.walkingMinutes ?? NA) - (b.option.walkingMinutes ?? NA);
    const imp = IMPACT_RANK[a.assessment.impact] - IMPACT_RANK[b.assessment.impact];
    const safe = (n: number) => (Number.isNaN(n) ? 0 : n);
    switch (key) {
      case "duration":
        return safe(dur) || safe(chg) || safe(walk);
      case "changes":
        return safe(chg) || safe(dur) || safe(walk);
      case "walking":
        return safe(walk) || safe(dur) || safe(chg);
      default:
        return safe(imp) || safe(dur) || safe(chg) || safe(walk);
    }
  };
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/**
 * @param avoidLineIds lines to check avoidance against (e.g. lines disrupted on the usual route).
 *        Defaults to every line any option reports as disrupted.
 */
export function rankOptions(
  options: RouteOption[],
  assessments: Record<string, RouteAssessment>,
  sort: SortKey = "recommended",
  avoidLineIds?: string[],
): RankedOption[] {
  const withAssessment = options.filter((o) => assessments[o.id]);
  if (withAssessment.length === 0) return [];

  const reference =
    avoidLineIds ??
    [...new Set(withAssessment.flatMap((o) => disruptedLineIds(assessments[o.id])))];

  const durations = withAssessment.map((o) => o.durationMinutes).filter((d): d is number => d != null);
  const walks = withAssessment.map((o) => o.walkingMinutes).filter((d): d is number => d != null);
  const minDuration = durations.length ? Math.min(...durations) : undefined;
  const minChanges = Math.min(...withAssessment.map((o) => o.changes));
  const minWalk = walks.length ? Math.min(...walks) : undefined;

  const ranked: RankedOption[] = withAssessment.map((option) => {
    const assessment = assessments[option.id];
    const avoids = reference.filter((id) => !option.lineIds.includes(id));
    return {
      option,
      assessment,
      avoidsLineIds: avoids,
      tradeOffs: [],
      isFastest: minDuration != null && option.durationMinutes === minDuration,
      isFewestChanges: option.changes === minChanges,
      isLeastWalking: minWalk != null && option.walkingMinutes === minWalk,
    };
  });

  ranked.sort(compareBy(sort));

  // Describe each option relative to the fastest option, in plain English.
  const fastest = [...ranked].sort(compareBy("duration"))[0];
  for (const r of ranked) {
    const t: string[] = [];
    if (r === fastest || r.option.durationMinutes == null || fastest.option.durationMinutes == null) {
      if (r.isFastest && ranked.length > 1) t.push("Fastest option returned");
    } else {
      const diff = r.option.durationMinutes - fastest.option.durationMinutes;
      t.push(diff === 0 ? "Same journey time as the fastest" : `${plural(diff, "min")} slower than the fastest`);
      const chg = r.option.changes - fastest.option.changes;
      if (chg !== 0) t.push(chg < 0 ? plural(-chg, "fewer change") : plural(chg, "more change"));
      if (r.option.walkingMinutes != null && fastest.option.walkingMinutes != null) {
        const w = r.option.walkingMinutes - fastest.option.walkingMinutes;
        if (w !== 0) t.push(w < 0 ? `${plural(-w, "min")} less walking` : `${plural(w, "min")} more walking`);
      }
    }
    if (r.option.changes === 0) t.push("No changes");
    if (r.avoidsLineIds.length > 0 && reference.length > 0) {
      t.push(`Doesn't use ${r.avoidsLineIds.length === reference.length ? "any of the disrupted lines" : "some of the disrupted lines"}`);
    }
    r.tradeOffs = t;
  }

  return ranked;
}
