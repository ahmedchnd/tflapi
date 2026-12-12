/** Response payloads of this app's /api routes (shared by server and client). */
import type { Arrival, LineStatus, Location, RouteAssessment, RouteOption, StopSummary } from "./types";

export interface DisambiguationChoice {
  location: Location;
  matchQuality?: number;
}

export type JourneyPlanData =
  | {
      kind: "options";
      options: RouteOption[];
      assessments: Record<string, RouteAssessment>;
      lineStatuses: LineStatus[];
      /** When the line status used for assessments was fetched (null if it failed). */
      statusFetchedAt: string | null;
    }
  | { kind: "ambiguous"; from: DisambiguationChoice[] | null; to: DisambiguationChoice[] | null };

export interface ArrivalsBoardData {
  stop: StopSummary;
  queriedStops: StopSummary[];
  omittedStops: StopSummary[];
  arrivals: Arrival[];
  failedStopIds: string[];
}

export interface HealthData {
  demoMode: boolean;
  hasAppKey: boolean;
  rateLimitPerMinute: number;
}
