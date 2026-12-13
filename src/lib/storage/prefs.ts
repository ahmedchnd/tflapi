/** Device-local stores for favourite stops, settings and in-app alerts. */
import { z } from "zod";
import { DEFAULT_ALERT_PREFERENCES, type AppAlert, type WatchState } from "@/lib/domain/alerts";
import { Store } from "./store";

// ---------------------------------------------------------------- Favourite stops

export interface FavouriteStop {
  id: string;
  name: string;
  modes: string[];
  towards?: string;
  addedAt: string;
}

const FavouriteSchema = z.object({
  id: z.string().max(64),
  name: z.string().max(200),
  modes: z.array(z.string()),
  towards: z.string().optional(),
  addedAt: z.string(),
});

export const favouriteStops = new Store<FavouriteStop[]>("favourite-stops", z.array(FavouriteSchema), []);

export function toggleFavouriteStop(stop: Omit<FavouriteStop, "addedAt">) {
  favouriteStops.set((list) =>
    list.some((s) => s.id === stop.id)
      ? list.filter((s) => s.id !== stop.id)
      : [...list, { ...stop, addedAt: new Date().toISOString() }],
  );
}

// ---------------------------------------------------------------- Settings

export interface Settings {
  defaultModes: string[];
  alerts: typeof DEFAULT_ALERT_PREFERENCES;
}

export const DEFAULT_SETTINGS: Settings = {
  defaultModes: [],
  alerts: DEFAULT_ALERT_PREFERENCES,
};

const SettingsSchema = z.object({
  defaultModes: z.array(z.string()).default([]),
  alerts: z
    .object({
      enabled: z.boolean(),
      onAffected: z.boolean(),
      onMajor: z.boolean(),
      onImproved: z.boolean(),
    })
    .default(DEFAULT_ALERT_PREFERENCES),
});

export const settings = new Store<Settings>("settings", SettingsSchema as z.ZodType<Settings>, DEFAULT_SETTINGS);

// ---------------------------------------------------------------- Alerts

export interface AlertState {
  watch: WatchState;
  alerts: AppAlert[];
}

const AlertStateSchema = z.object({
  watch: z.record(
    z.string(),
    z.object({
      fingerprint: z.string(),
      impact: z.enum(["good", "possible", "minor", "major", "suspended", "unknown"]),
    }),
  ),
  alerts: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(["affected", "major", "improved"]),
      journeyId: z.string(),
      journeyName: z.string(),
      title: z.string(),
      body: z.string(),
      impact: z.enum(["good", "possible", "minor", "major", "suspended", "unknown"]),
      createdAt: z.string(),
      read: z.boolean(),
    }),
  ),
});

export const alertState = new Store<AlertState>("alerts", AlertStateSchema as z.ZodType<AlertState>, {
  watch: {},
  alerts: [],
});

export const MAX_ALERTS = 50;

// ---------------------------------------------------------------- My lines

/** Lines and bus routes the user chose to see first in "Network now". */
export interface MyLine {
  id: string;
  name: string;
  mode: string;
}

export const MAX_MY_LINES = 40; // matches the /api/status?lines= limit

const MyLineSchema = z.object({ id: z.string().max(64), name: z.string().max(100), mode: z.string().max(40) });

export const myLines = new Store<MyLine[]>("my-lines", z.array(MyLineSchema).max(MAX_MY_LINES), []);

export function toggleMyLine(line: MyLine) {
  myLines.set((list) =>
    list.some((l) => l.id === line.id)
      ? list.filter((l) => l.id !== line.id)
      : list.length >= MAX_MY_LINES
        ? list
        : [...list, line],
  );
}
