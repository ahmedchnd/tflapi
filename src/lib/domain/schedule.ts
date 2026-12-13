/**
 * Usual travel times for saved journeys, always in London time (handles
 * GMT/BST changes without a date library).
 */
import type { JourneySchedule } from "./types";

const partsFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  weekday: "short",
  hourCycle: "h23",
});

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export interface LondonParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  /** 1 = Monday … 7 = Sunday */
  weekday: number;
}

export function londonParts(date: Date): LondonParts {
  const p = Object.fromEntries(partsFmt.formatToParts(date).map((x) => [x.type, x.value]));
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour),
    minute: Number(p.minute),
    weekday: WEEKDAYS.indexOf(p.weekday) + 1,
  };
}

/** The UTC instant for a London wall-clock time. */
export function londonToUtc(year: number, month: number, day: number, hour: number, minute: number): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  // London is UTC+0 or UTC+1; correct by the observed offset at the guess.
  const p = londonParts(new Date(guess));
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  const offset = asUtc - guess;
  return new Date(guess - offset);
}

export function parseTime(time: string): { hour: number; minute: number } | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  return m ? { hour: Number(m[1]), minute: Number(m[2]) } : null;
}

/** All scheduled trip times between `from` and `to`. */
export function occurrences(schedule: JourneySchedule, from: Date, to: Date): Date[] {
  const t = parseTime(schedule.time);
  if (!t || schedule.days.length === 0) return [];
  const out: Date[] = [];
  // Walk London calendar days from the day before `from` to cover offsets.
  const start = londonParts(new Date(from.getTime() - 86_400_000));
  for (let i = 0; i < 40; i++) {
    const day = new Date(Date.UTC(start.year, start.month - 1, start.day + i, 12));
    const p = londonParts(day);
    const at = londonToUtc(p.year, p.month, p.day, t.hour, t.minute);
    if (at > to) break;
    if (at >= from && schedule.days.includes(p.weekday)) out.push(at);
  }
  return out;
}

export function nextOccurrence(schedule: JourneySchedule, now: Date = new Date()): Date | undefined {
  return occurrences(schedule, now, new Date(now.getTime() + 8 * 86_400_000))[0];
}

/**
 * A trip is "up next" from 90 minutes before its usual time until 20 minutes after.
 * Returns the trip time if so.
 */
export function upNextAt(schedule: JourneySchedule | undefined, now: Date = new Date(), beforeMin = 90, afterMin = 20): Date | undefined {
  if (!schedule) return undefined;
  return occurrences(schedule, new Date(now.getTime() - afterMin * 60_000), new Date(now.getTime() + beforeMin * 60_000))[0];
}

export function describeDays(days: number[]): string {
  const d = [...new Set(days)].sort();
  const key = d.join("");
  if (key === "1234567") return "Every day";
  if (key === "12345") return "Weekdays";
  if (key === "67") return "Weekends";
  return d.map((x) => WEEKDAYS[x - 1]).join(", ");
}

export function describeSchedule(s: JourneySchedule): string {
  return `${describeDays(s.days)} · ${s.time}`;
}

const tripFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export function describeTrip(date: Date): string {
  return tripFmt.format(date);
}

/** TfL Journey Planner date/time parameters (yyyyMMdd, HHmm) for a London time. */
export function plannerDateTime(date: Date): { date: string; time: string } {
  const p = londonParts(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return { date: `${p.year}${pad(p.month)}${pad(p.day)}`, time: `${pad(p.hour)}${pad(p.minute)}` };
}
