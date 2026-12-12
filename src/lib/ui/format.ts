/** Display formatting helpers. All clock times are shown in London time. */

const clockFmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const dateTimeFmt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/London",
});

/**
 * TfL Journey Planner times have no offset and are London local time
 * (e.g. "2026-12-12T22:30:00"). Show them as-is rather than re-zoning.
 */
export function plannerClock(value: string | undefined): string | undefined {
  const m = value && /T(\d{2}):(\d{2})/.exec(value);
  return m ? `${m[1]}:${m[2]}` : undefined;
}

export function clock(value: string | number | Date | undefined): string | undefined {
  if (value === undefined) return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : clockFmt.format(d);
}

export function dateTime(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : dateTimeFmt.format(d);
}

export function relativeTime(value: string | number | Date | undefined, now = Date.now()): string {
  if (value === undefined) return "unknown";
  const t = new Date(value).getTime();
  if (Number.isNaN(t)) return "unknown";
  const s = Math.round((now - t) / 1000);
  if (s < 10) return "just now";
  if (s < 60) return `${s} sec ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  return dateTime(new Date(t).toISOString()) ?? "a while ago";
}

export function minutes(n: number | undefined): string | undefined {
  if (n == null) return undefined;
  if (n < 60) return `${n} min`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}

export function countdown(seconds: number): string {
  if (seconds < 45) return "Due";
  return `${Math.round(seconds / 60)} min`;
}

export function pence(p: number | undefined): string | undefined {
  return p == null ? undefined : `£${(p / 100).toFixed(2)}`;
}

/** "Waterloo Underground Station" → "Waterloo" for compact display. */
export function shortStopName(name: string): string {
  return name
    .replace(/\s+(Underground|DLR|Rail|Overground|Elizabeth line|Tram|Bus)\s+Station$/i, "")
    .replace(/\s+Station$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}
