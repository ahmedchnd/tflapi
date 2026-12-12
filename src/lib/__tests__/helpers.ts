import type { LineStatus, LineStatusEntry, StatusLevel } from "@/lib/domain/types";
import type { MatchableRoute } from "@/lib/domain/matching";
import { levelForDescription, worstLevel } from "@/lib/domain/status";

export function entry(description: string, extra: Partial<LineStatusEntry> = {}): LineStatusEntry {
  return {
    severity: 0,
    description,
    level: levelForDescription(description) as StatusLevel,
    sectionLimited: false,
    affectedStopIds: [],
    isNow: true,
    ...extra,
  };
}

export function line(lineId: string, entries: LineStatusEntry[], modeName = "tube", lineName?: string): LineStatus {
  return { lineId, lineName: lineName ?? lineId[0].toUpperCase() + lineId.slice(1), modeName, statuses: entries, worstLevel: worstLevel(entries) };
}

export function route(...legs: Array<{ lines: string[]; stops?: string[]; mode?: string } | "walk">): MatchableRoute {
  return {
    legs: legs.map((l) =>
      l === "walk"
        ? { mode: "walking", isWalking: true, lineIds: [], lineNames: [], stopIds: [] }
        : { mode: l.mode ?? "tube", isWalking: false, lineIds: l.lines, lineNames: l.lines, stopIds: l.stops ?? [], disruptions: [] },
    ),
  };
}
