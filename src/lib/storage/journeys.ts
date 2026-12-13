/**
 * Saved journey repository (device-local). Pure CRUD logic is separated from
 * the Store so it can be unit tested and reused by a future cloud backend.
 */
import { z } from "zod";
import type { JourneySchedule, Location, RouteOption, RouteSnapshot, SavedJourney } from "@/lib/domain/types";
import { Store, type KeyValueBackend, defaultBackend } from "./store";

const LocationSchema = z.object({
  plannerId: z.string().min(1).max(64),
  name: z.string().min(1).max(200),
  kind: z.enum(["stop", "postcode", "coordinates"]),
  stopId: z.string().max(64).optional(),
  modes: z.array(z.string()).optional(),
  zone: z.string().optional(),
  towards: z.string().optional(),
  indicator: z.string().optional(),
  lat: z.number().optional(),
  lon: z.number().optional(),
});

const SnapshotSchema = z.object({
  summary: z.string(),
  lineIds: z.array(z.string()),
  modes: z.array(z.string()),
  legs: z.array(
    z.object({
      mode: z.string(),
      isWalking: z.boolean(),
      lineIds: z.array(z.string()),
      lineNames: z.array(z.string()),
      stopIds: z.array(z.string()),
      summary: z.string(),
      durationMinutes: z.number().optional(),
    }),
  ),
});

export const SavedJourneySchema = z.object({
  id: z.string(),
  name: z.string().max(80).optional(),
  origin: LocationSchema,
  destination: LocationSchema,
  notes: z.string().max(500).optional(),
  modes: z.array(z.string()),
  pinned: z.boolean(),
  order: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
  usualRoute: SnapshotSchema.optional(),
  otherRoutes: z.array(SnapshotSchema).optional(),
  routeSnapshotAt: z.string().optional(),
  schedule: z
    .object({
      days: z.array(z.number().int().min(1).max(7)).min(1),
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    })
    .optional(),
});

/** Invalid entries are dropped individually rather than wiping the whole list. */
const JourneyListSchema = z.array(z.unknown()).transform((items) =>
  items.flatMap((i) => {
    const r = SavedJourneySchema.safeParse(i);
    return r.success ? [r.data as SavedJourney] : [];
  }),
);

export interface JourneyInput {
  name?: string;
  origin: Location;
  destination: Location;
  notes?: string;
  modes?: string[];
  pinned?: boolean;
  usualRoute?: RouteSnapshot;
  otherRoutes?: RouteSnapshot[];
  /** Pass null when editing to remove a schedule. */
  schedule?: JourneySchedule | null;
}

export function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `j_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function tidy(s: string | undefined, max: number): string | undefined {
  const t = s?.trim().slice(0, max);
  return t ? t : undefined;
}

export function validateInput(input: JourneyInput): string | null {
  if (!input.origin?.plannerId) return "Choose a starting point from the suggestions.";
  if (!input.destination?.plannerId) return "Choose a destination from the suggestions.";
  if (input.origin.plannerId === input.destination.plannerId) return "Start and destination must be different.";
  return null;
}

// ---------------------------------------------------------------- Pure operations

/** Pinned first, then by user order. */
export function sortJourneys(list: SavedJourney[]): SavedJourney[] {
  return [...list].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.order - b.order);
}

export function addJourney(list: SavedJourney[], input: JourneyInput, now = new Date(), id = newId()): SavedJourney[] {
  const err = validateInput(input);
  if (err) throw new Error(err);
  const ts = now.toISOString();
  const journey: SavedJourney = {
    id,
    name: tidy(input.name, 80),
    origin: input.origin,
    destination: input.destination,
    notes: tidy(input.notes, 500),
    modes: input.modes ?? [],
    pinned: input.pinned ?? false,
    order: list.reduce((m, j) => Math.max(m, j.order), -1) + 1,
    createdAt: ts,
    updatedAt: ts,
    usualRoute: input.usualRoute,
    otherRoutes: input.otherRoutes?.slice(0, 3),
    routeSnapshotAt: input.usualRoute ? ts : undefined,
    schedule: input.schedule ?? undefined,
  };
  return [...list, journey];
}

export function updateJourney(
  list: SavedJourney[],
  id: string,
  patch: Partial<JourneyInput>,
  now = new Date(),
): SavedJourney[] {
  return list.map((j) => {
    if (j.id !== id) return j;
    const merged: SavedJourney = {
      ...j,
      ...("name" in patch ? { name: tidy(patch.name, 80) } : {}),
      ...("notes" in patch ? { notes: tidy(patch.notes, 500) } : {}),
      ...(patch.origin ? { origin: patch.origin } : {}),
      ...(patch.destination ? { destination: patch.destination } : {}),
      ...(patch.modes ? { modes: patch.modes } : {}),
      ...(patch.pinned !== undefined ? { pinned: patch.pinned } : {}),
      ...("schedule" in patch ? { schedule: patch.schedule ?? undefined } : {}),
      updatedAt: now.toISOString(),
    };
    const endpointsChanged =
      (patch.origin && patch.origin.plannerId !== j.origin.plannerId) ||
      (patch.destination && patch.destination.plannerId !== j.destination.plannerId);
    if ("usualRoute" in patch) {
      merged.usualRoute = patch.usualRoute;
      merged.otherRoutes = patch.otherRoutes?.slice(0, 3);
      merged.routeSnapshotAt = patch.usualRoute ? now.toISOString() : undefined;
    } else if (endpointsChanged) {
      // The saved route no longer describes this journey.
      merged.usualRoute = undefined;
      merged.otherRoutes = undefined;
      merged.routeSnapshotAt = undefined;
    }
    const err = validateInput(merged);
    if (err) throw new Error(err);
    return merged;
  });
}

export function removeJourney(list: SavedJourney[], id: string): SavedJourney[] {
  return list.filter((j) => j.id !== id);
}

/** Move a journey up (-1) or down (+1) within the displayed order. */
export function moveJourney(list: SavedJourney[], id: string, delta: -1 | 1): SavedJourney[] {
  const sorted = sortJourneys(list);
  const idx = sorted.findIndex((j) => j.id === id);
  const target = idx + delta;
  if (idx < 0 || target < 0 || target >= sorted.length) return list;
  if (sorted[idx].pinned !== sorted[target].pinned) return list; // can't cross the pinned boundary
  const swapped = [...sorted];
  [swapped[idx], swapped[target]] = [swapped[target], swapped[idx]];
  return swapped.map((j, i) => ({ ...j, order: i }));
}

export function togglePin(list: SavedJourney[], id: string, now = new Date()): SavedJourney[] {
  return list.map((j) => (j.id === id ? { ...j, pinned: !j.pinned, updatedAt: now.toISOString() } : j));
}

export function snapshotFromOption(option: RouteOption): RouteSnapshot {
  const transit = option.legs.filter((l) => !l.isWalking);
  const summary =
    transit.length === 0
      ? "Walk"
      : transit.map((l) => (l.lineNames.length ? l.lineNames.join(" / ") : l.mode)).join(" → ");
  return {
    summary,
    lineIds: option.lineIds,
    modes: option.modes,
    legs: option.legs.map((l) => ({
      mode: l.mode,
      isWalking: l.isWalking,
      lineIds: l.lineIds,
      lineNames: l.lineNames,
      stopIds: l.stops.map((s) => s.id).filter((x): x is string => Boolean(x)),
      summary: l.summary,
      durationMinutes: l.durationMinutes,
    })),
  };
}

// ---------------------------------------------------------------- Repository

export function createJourneyStore(backend: () => KeyValueBackend = defaultBackend) {
  const store = new Store<SavedJourney[]>("journeys", JourneyListSchema as unknown as z.ZodType<SavedJourney[]>, [], backend);
  return {
    store,
    list: () => sortJourneys(store.get()),
    get: (id: string) => store.get().find((j) => j.id === id),
    add: (input: JourneyInput) => {
      const id = newId();
      store.set((l) => addJourney(l, input, new Date(), id));
      return id;
    },
    update: (id: string, patch: Partial<JourneyInput>) => store.set((l) => updateJourney(l, id, patch)),
    remove: (id: string) => store.set((l) => removeJourney(l, id)),
    move: (id: string, delta: -1 | 1) => store.set((l) => moveJourney(l, id, delta)),
    togglePin: (id: string) => store.set((l) => togglePin(l, id)),
    clear: () => store.clear(),
  };
}

export const journeys = createJourneyStore();

export function journeyTitle(j: Pick<SavedJourney, "name" | "origin" | "destination">): string {
  return j.name || `${j.origin.name} to ${j.destination.name}`;
}
