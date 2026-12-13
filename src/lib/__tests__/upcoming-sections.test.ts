import { describe, expect, it } from "vitest";
import { assessRoute } from "@/lib/domain/matching";
import { resolveSection, type RouteSequence } from "@/lib/domain/sections";
import { assessUpcoming } from "@/lib/domain/upcoming";
import piccadilly from "@/lib/tfl/fixtures/sequences/piccadilly.json";
import upcomingFixture from "@/lib/tfl/fixtures/upcoming.json";
import { parseLineStatuses } from "@/lib/tfl/parse";
import { entry, line, route } from "./helpers";

const picc: RouteSequence = { lineId: "piccadilly", stations: piccadilly.stations, routes: piccadilly.orderedLineRoutes };
const REASON = "Piccadilly Line: No service between Rayners Lane and Uxbridge due to shortage of available trains. GOOD SERVICE on the rest of the line.";
const statuses = [
  line("piccadilly", [entry("Part Suspended", { reason: REASON, sectionLimited: true, section: resolveSection(REASON, picc) })]),
];

describe("section-aware matching", () => {
  it("doesn't flag a route on another part of the line, and says why", () => {
    // Holborn → King's Cross → Caledonian Road: central Piccadilly
    const a = assessRoute(route({ lines: ["piccadilly"], stops: ["940GZZLUHBN", "940GZZLURSQ", "940GZZLUKSX"] }), statuses);
    expect(a.impact).toBe("good");
    expect(a.issues).toHaveLength(0);
    expect(a.notes[0]).toMatch(/between Rayners Lane and Uxbridge.*not the part/);
  });

  it("confirms impact for a route through the section", () => {
    // Rayners Lane → Eastcote → Ruislip Manor
    const a = assessRoute(route({ lines: ["piccadilly"], stops: ["940GZZLURYL", "940GZZLUEAE", "940GZZLURSM"] }), statuses);
    expect(a.impact).toBe("major");
    expect(a.issues[0].confidence).toBe("confirmed");
    expect(a.issues[0].explanation).toMatch(/travels through that section/);
  });

  it("is only 'possible' when the route just touches the edge", () => {
    // South Harrow → Rayners Lane (ends at the section boundary)
    const a = assessRoute(route({ lines: ["piccadilly"], stops: ["940GZZLUSHH", "940GZZLUAMS", "940GZZLURYL"] }), statuses);
    expect(a.impact).toBe("possible");
  });

  it("falls back to cautious matching when the leg's stops aren't known", () => {
    const a = assessRoute(route({ lines: ["piccadilly"], stops: ["940GZZLUHBN", "940GZZLUKSX"] }), statuses);
    expect(a.impact).toBe("possible");
  });

  it("confirms impact when a route boards at a closed station", () => {
    const closed = [line("elizabeth", [entry("Reduced Service", { reason: "x", section: { resolved: false, text: "", stopIds: [], closedStopIds: ["910GHANWELL"], closedNames: ["Hanwell"] } })], "elizabeth-line")];
    const a = assessRoute(route({ lines: ["elizabeth"], stops: ["910GHANWELL", "910GEALINGB", "910GPADTLL"], mode: "elizabeth-line" }), closed);
    expect(a.impact).toBe("major");
    expect(a.issues[0].explanation).toMatch(/Hanwell is closed/);
  });
});

describe("assessUpcoming (recorded planned works, 13 Dec 2026)", () => {
  const upcoming = parseLineStatuses(upcomingFixture);
  const northernRoute = route({ lines: ["northern"], stops: ["940GZZLUWLO", "940GZZLUEMB", "940GZZLUCHX"] });
  const now = new Date("2026-12-13T12:00:00Z");

  it("groups the same strike notice and flags overlapping usual trips", () => {
    const items = assessUpcoming(northernRoute, upcoming, { days: [5], time: "08:15" }, now); // Fridays
    const strike = items.find((i) => /strike/i.test(i.issue.reason ?? "") && i.startsAt?.startsWith("2026-12-17"));
    expect(strike).toBeDefined();
    expect(strike!.issue.impact).toBe("possible");
    expect(strike!.affectedTrips).toEqual(["2026-12-18T08:15:00.000Z"]);
    expect(items[0]).toBe(strike); // overlapping items sort first
  });

  it("ignores lines the route doesn't use and works without a schedule", () => {
    const items = assessUpcoming(route({ lines: ["dlr"] }), upcoming, undefined, now);
    expect(items).toEqual([]);
    const noSchedule = assessUpcoming(northernRoute, upcoming, undefined, now);
    expect(noSchedule.length).toBeGreaterThan(0);
    expect(noSchedule.every((i) => i.affectedTrips.length === 0)).toBe(true);
  });

  it("drops events whose periods have all passed", () => {
    expect(assessUpcoming(northernRoute, upcoming, undefined, new Date("2027-01-01T00:00:00Z"))).toEqual([]);
  });
});
