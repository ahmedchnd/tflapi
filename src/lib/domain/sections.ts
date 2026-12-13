/**
 * Resolving TfL's free-text disruption sections to concrete stops.
 *
 * TfL line status rarely lists affected stops, but its wording usually names
 * them: "No service between Rayners Lane and Uxbridge", "between White City
 * and Ealing Broadway / Northolt", "Acton Main Line, Hanwell and West Ealing
 * stations are CLOSED". Combined with the line's ordered stop sequences
 * (/Line/{id}/Route/Sequence) we can work out which stops are inside the
 * affected section, and so whether a route actually travels through it.
 *
 * This is deliberately conservative: a section only counts as resolved when
 * every named end point matches a station on the line and an ordered route
 * contains them. Anything else stays "unresolved" and is treated as uncertain.
 */

export interface RouteSequence {
  lineId: string;
  /** Ordered stop ids for each route of the line, in TfL's outbound direction. */
  routes: Array<{ name: string; naptanIds: string[] }>;
  /** Stops that appear in the routes (ids match `routes`), with their hub/parent id if any. */
  stations: Array<{ id: string; name: string; parentId?: string | null }>;
}

export interface SectionInfo {
  /** True when every named section could be mapped to stops on the line. */
  resolved: boolean;
  /** Human-readable section, e.g. "between Rayners Lane and Uxbridge". */
  text: string;
  /** Every stop inside the affected section(s), end points included. */
  stopIds: string[];
  /** Stations TfL says are closed. */
  closedStopIds: string[];
  closedNames: string[];
}

export interface ParsedSection {
  from: string[];
  to: string[];
  via?: string;
  text: string;
}

/** Lower-case, strip station suffixes and punctuation so TfL's prose matches station names. */
export function normaliseStationName(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/\bst\.\s*/g, "st ")
    .replace(/['’`.]/g, "")
    .replace(/\b(underground|dlr|rail|tram|overground|elizabeth line)\s+station\b/g, "")
    .replace(/\bstation\b/g, "")
    .replace(/\bairport\b/g, "")
    .replace(/[-–—/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const CLAUSE_END =
  /(?=\s+and\s+between\b|[.;:,](?:\s|$)|\s+due\b|\s+while\b|\s+because\b|\s+until\b|\s+from\s+\d|\s+(?:on|this|every)\s+(?:mon|tue|wed|thu|fri|sat|sun|week)|\s+with\b|\s+for\b|\s+after\b|\s+before\b|\s+-\s|$)/i;

/** Extract "between A and B [via C]" clauses. "A / B" means either end point. */
export function parseSections(reason: string): { sections: ParsedSection[]; closed: string[] } {
  const text = reason.replace(/\bSt\.\s/g, "St ").replace(/\s+/g, " ");
  const sections: ParsedSection[] = [];
  const re = /\bbetween\s+/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const rest = text.slice(m.index + m[0].length);
    const end = CLAUSE_END.exec(rest);
    const clause = (end ? rest.slice(0, end.index) : rest).trim();
    const andIdx = clause.search(/\s+and\s+/i);
    if (andIdx <= 0) continue;
    const fromPart = clause.slice(0, andIdx);
    let toPart = clause.slice(andIdx).replace(/^\s+and\s+/i, "");
    let via: string | undefined;
    const viaMatch = /\s+via\s+(.+)$/i.exec(toPart);
    if (viaMatch) {
      via = viaMatch[1].trim();
      toPart = toPart.slice(0, viaMatch.index);
    }
    const split = (s: string) =>
      s
        .split(/\s*\/\s*/)
        .map((x) => x.trim())
        .filter(Boolean);
    sections.push({ from: split(fromPart), to: split(toPart), via, text: `between ${clause}` });
  }

  const closed: string[] = [];
  for (const sentence of text.split(/(?<=[.!])\s+/)) {
    const c = /^(.*?)\s+stations?\s+(?:is|are|will be)\s+(?:closed|shut)\b/i.exec(sentence);
    if (!c) continue;
    const names = c[1]
      .replace(/^.*?:\s*/, "")
      .split(/\s*,\s*|\s+and\s+/i)
      .map((x) => x.trim())
      .filter(Boolean);
    closed.push(...names);
  }
  return { sections, closed };
}

function stationIdsByName(seq: RouteSequence, name: string): string[] {
  const target = normaliseStationName(name);
  if (!target) return [];
  const exact = seq.stations.filter((s) => normaliseStationName(s.name) === target);
  if (exact.length) return exact.map((s) => s.id);
  // "Edgware Road" → "Edgware Road (Circle Line)"; "Heathrow Terminal 4" → "Heathrow Terminal 4"
  return seq.stations
    .filter((s) => {
      const n = normaliseStationName(s.name);
      return n.startsWith(`${target} (`) || n.replace(/\s*\(.*?\)\s*/g, " ").trim() === target;
    })
    .map((s) => s.id);
}

export function resolveSection(reason: string | undefined, seq: RouteSequence): SectionInfo | undefined {
  if (!reason) return undefined;
  const { sections, closed } = parseSections(reason);
  if (sections.length === 0 && closed.length === 0) return undefined;

  const stopIds = new Set<string>();
  const parentOf = new Map(seq.stations.map((st) => [st.id, st.parentId ?? undefined]));
  let allResolved = sections.length > 0;

  for (const s of sections) {
    const fromIds = s.from.flatMap((n) => stationIdsByName(seq, n));
    const toIds = s.to.flatMap((n) => stationIdsByName(seq, n));
    const viaIds = s.via ? stationIdsByName(seq, s.via) : [];
    // Every named end point must exist on this line.
    const everyNameFound =
      s.from.every((n) => stationIdsByName(seq, n).length > 0) && s.to.every((n) => stationIdsByName(seq, n).length > 0);
    let found = false;
    if (everyNameFound) {
      for (const route of seq.routes) {
        for (const a of fromIds) {
          const ia = route.naptanIds.indexOf(a);
          if (ia < 0) continue;
          for (const b of toIds) {
            const ib = route.naptanIds.indexOf(b);
            if (ib < 0) continue;
            const slice = route.naptanIds.slice(Math.min(ia, ib), Math.max(ia, ib) + 1);
            if (viaIds.length && !slice.some((id) => viaIds.includes(id))) continue;
            for (const id of slice) {
              stopIds.add(id);
              const parent = parentOf.get(id);
              if (parent) stopIds.add(parent); // legs sometimes record the hub id
            }
            found = true;
          }
        }
      }
    }
    if (!found) allResolved = false;
  }

  const closedStopIds: string[] = [];
  const closedNames: string[] = [];
  for (const name of closed) {
    const ids = stationIdsByName(seq, name);
    if (ids.length) {
      for (const id of ids) {
        closedStopIds.push(id);
        const parent = parentOf.get(id);
        if (parent) closedStopIds.push(parent);
      }
      closedNames.push(name);
    }
  }

  if (sections.length === 0 && closedStopIds.length === 0) return undefined;
  return {
    resolved: allResolved,
    text: sections.map((s) => s.text).join("; "),
    stopIds: allResolved ? [...stopIds] : [],
    closedStopIds,
    closedNames,
  };
}

/**
 * Which way a leg travels on a line: TfL's "outbound" if the next stop comes
 * later in an outbound route than the boarding stop, "inbound" if earlier.
 */
export function legDirection(seq: RouteSequence, fromId: string, nextId: string): "outbound" | "inbound" | null {
  for (const route of seq.routes) {
    const a = route.naptanIds.indexOf(fromId);
    const b = route.naptanIds.indexOf(nextId);
    if (a >= 0 && b >= 0 && a !== b) return b > a ? "outbound" : "inbound";
  }
  return null;
}
