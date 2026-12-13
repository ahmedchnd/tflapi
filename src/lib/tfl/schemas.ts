/**
 * Runtime validation for the parts of TfL Unified API responses we rely on.
 *
 * Schemas only describe fields we use; everything is optional/nullable unless
 * we genuinely cannot proceed without it. Unknown fields are ignored. Items
 * in arrays are validated one by one (see parse.ts) so a single malformed
 * entry doesn't discard a whole response.
 *
 * Verified against live responses from api.tfl.gov.uk and the published
 * swagger spec (https://api.tfl.gov.uk/swagger/docs/v1) in December 2026.
 */
import { z } from "zod";

const str = z.string().nullish();
const num = z.number().nullish();

export const ValidityPeriodSchema = z.object({
  fromDate: str,
  toDate: str,
  isNow: z.boolean().nullish(),
});

export const DisruptionSchema = z.object({
  category: str,
  categoryDescription: str,
  type: str,
  description: str,
  summary: str,
  additionalInfo: str,
  lastUpdate: str,
  affectedStops: z.array(z.object({ id: str, naptanId: str, commonName: str })).nullish(),
});

export const LineStatusEntrySchema = z.object({
  statusSeverity: num,
  statusSeverityDescription: str,
  reason: str,
  validityPeriods: z.array(ValidityPeriodSchema).nullish(),
  disruption: DisruptionSchema.nullish(),
});

/** GET /Line/Mode/{modes}/Status and /Line/{ids}/Status → Line[] */
export const LineSchema = z.object({
  id: z.string(),
  name: str,
  modeName: str,
  modified: str,
  lineStatuses: z.array(z.unknown()).nullish(),
});

/** GET /StopPoint/Search/{query} → SearchResponse */
export const MatchedStopSchema = z.object({
  id: z.string(),
  icsId: str,
  name: z.string(),
  modes: z.array(z.string()).nullish(),
  zone: str,
  towards: str,
  lat: num,
  lon: num,
});

export const SearchResponseSchema = z.object({
  total: num,
  matches: z.array(z.unknown()).nullish(),
});

/** Journey Planner StopPoint/Place used in legs. */
const PointSchema = z.object({
  naptanId: str,
  icsCode: str,
  commonName: str,
  lat: num,
  lon: num,
});

export const LegSchema = z.object({
  duration: num,
  distance: num,
  departureTime: str,
  arrivalTime: str,
  instruction: z.object({ summary: str, detailed: str }).nullish(),
  mode: z.object({ id: z.string(), name: str }),
  departurePoint: PointSchema.nullish(),
  arrivalPoint: PointSchema.nullish(),
  routeOptions: z
    .array(
      z.object({
        name: str,
        directions: z.array(z.string().nullish()).nullish(),
        lineIdentifier: z.object({ id: str, name: str }).nullish(),
      }),
    )
    .nullish(),
  path: z
    .object({ stopPoints: z.array(z.object({ id: str, name: str })).nullish() })
    .nullish(),
  disruptions: z.array(DisruptionSchema).nullish(),
});

export const JourneySchema = z.object({
  startDateTime: str,
  arrivalDateTime: str,
  duration: num,
  legs: z.array(z.unknown()),
  fare: z.object({ totalCost: num }).nullish(),
});

/** GET /Journey/JourneyResults/{from}/to/{to} (HTTP 200) → ItineraryResult */
export const ItineraryResultSchema = z.object({
  journeys: z.array(z.unknown()).nullish(),
  recommendedMaxAgeMinutes: num,
});

const DisambiguationOptionSchema = z.object({
  parameterValue: z.string(),
  matchQuality: num,
  place: z
    .object({ commonName: str, placeType: str, lat: num, lon: num, icsCode: str, naptanId: str })
    .nullish(),
});

const DisambiguationSchema = z.object({
  matchStatus: str,
  disambiguationOptions: z.array(DisambiguationOptionSchema).nullish(),
});

/** GET /Journey/JourneyResults/{from}/to/{to} (HTTP 300) → DisambiguationResult */
export const DisambiguationResultSchema = z.object({
  fromLocationDisambiguation: DisambiguationSchema.nullish(),
  toLocationDisambiguation: DisambiguationSchema.nullish(),
});

/** GET /StopPoint/{id}/Arrivals → Prediction[] */
export const PredictionSchema = z.object({
  id: z.string(),
  naptanId: str,
  stationName: str,
  lineId: str,
  lineName: str,
  platformName: str,
  direction: str,
  destinationName: str,
  towards: str,
  timeToStation: num,
  expectedArrival: str,
  currentLocation: str,
  vehicleId: str,
  modeName: str,
});

/** GET /StopPoint/{id} → StopPoint (with nested children) */
export interface RawStopPoint {
  naptanId?: string | null;
  id?: string | null;
  commonName?: string | null;
  stopType?: string | null;
  indicator?: string | null;
  modes?: string[] | null;
  lines?: Array<{ id?: string | null; name?: string | null }> | null;
  children?: RawStopPoint[] | null;
  lat?: number | null;
  lon?: number | null;
  distance?: number | null;
  additionalProperties?: Array<{ key?: string | null; value?: string | null }> | null;
}

export const StopPointSchema: z.ZodType<RawStopPoint> = z.lazy(() =>
  z.object({
    naptanId: str,
    id: str,
    commonName: str,
    stopType: str,
    indicator: str,
    modes: z.array(z.string()).nullish(),
    lines: z.array(z.object({ id: str, name: str })).nullish(),
    children: z.array(StopPointSchema).nullish(),
    lat: num,
    lon: num,
    distance: num,
    additionalProperties: z.array(z.object({ key: str, value: str })).nullish(),
  }),
);

/** GET /StopPoint?lat&lon&stopTypes&radius → StopPointsResponse */
export const StopPointsResponseSchema = z.object({
  stopPoints: z.array(z.unknown()).nullish(),
});

/** GET /Line/{id}/Route/Sequence/{direction} → RouteSequence */
export const RouteSequenceSchema = z.object({
  lineId: z.string(),
  stopPointSequences: z
    .array(
      z.object({
        stopPoint: z.array(z.object({ id: z.string(), name: str, topMostParentId: str })).nullish(),
      }),
    )
    .nullish(),
  orderedLineRoutes: z.array(z.object({ name: str, naptanIds: z.array(z.string()).nullish() })).nullish(),
});
