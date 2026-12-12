import { describe, expect, it } from "vitest";
import { assessRoute, lineIdsForRoute } from "@/lib/domain/matching";
import { isSectionLimited, levelForDescription } from "@/lib/domain/status";
import { entry, line, route } from "./helpers";

describe("status normalisation", () => {
  it("maps TfL descriptions to levels", () => {
    expect(levelForDescription("Good Service")).toBe("good");
    expect(levelForDescription("Minor Delays")).toBe("minor");
    expect(levelForDescription("Severe Delays")).toBe("major");
    expect(levelForDescription("Part Suspended")).toBe("major");
    expect(levelForDescription("Suspended")).toBe("suspended");
    expect(levelForDescription("Planned Closure")).toBe("suspended");
    expect(levelForDescription("Special Service")).toBe("info");
    expect(levelForDescription("Something New")).toBe("unknown");
    expect(levelForDescription(undefined)).toBe("unknown");
  });

  it("detects section-limited wording but not causes", () => {
    expect(isSectionLimited("Severe Delays", "Severe delays between North Acton and Ealing Broadway")).toBe(true);
    expect(isSectionLimited("Part Suspended", undefined)).toBe(true);
    expect(isSectionLimited("Minor Delays", "Minor delays due to an earlier trespasser on track at Whitechapel.")).toBe(false);
  });
});

describe("assessRoute", () => {
  const statuses = [
    line("victoria", [entry("Good Service")]),
    line("district", [entry("Severe Delays", { reason: "District Line: Severe delays due to a signal failure." })]),
    line("central", [entry("Severe Delays", { reason: "Severe delays between A and B", sectionLimited: true })]),
    line("suffragette", [entry("Suspended")], "overground"),
    line("piccadilly", [entry("Part Suspended", { sectionLimited: true, affectedStopIds: ["940GZZLUHR4"] })]),
  ];

  it("reports no disruption without claiming a guarantee", () => {
    const a = assessRoute(route("walk", { lines: ["victoria"] }), statuses);
    expect(a.impact).toBe("good");
    expect(a.headline).toBe("No reported disruption");
    expect(a.explanation).toMatch(/No reported disruption found/);
  });

  it("never flags a route for a line it doesn't use", () => {
    const a = assessRoute(route({ lines: ["victoria"] }), statuses);
    expect(a.issues).toHaveLength(0);
  });

  it("treats a whole-line status on a used line as affecting the route", () => {
    const a = assessRoute(route({ lines: ["district"] }, { lines: ["victoria"] }), statuses);
    expect(a.impact).toBe("major");
    expect(a.issues[0]).toMatchObject({ lineId: "district", confidence: "line-wide", impact: "major" });
    expect(a.explanation).toMatch(/District line/);
  });

  it("marks section-limited alerts as possible impact, not confirmed", () => {
    const a = assessRoute(route({ lines: ["central"], stops: ["940GZZLUBNK"] }), statuses);
    expect(a.impact).toBe("possible");
    expect(a.issues[0].confidence).toBe("uncertain");
  });

  it("confirms impact when TfL lists an affected stop on the route (platform ids too)", () => {
    const a = assessRoute(route({ lines: ["piccadilly"], stops: ["940GZZLUHR4", "940GZZLUHRC"] }), statuses);
    expect(a.issues[0].confidence).toBe("confirmed");
    expect(a.impact).toBe("major");
    const b = assessRoute(route({ lines: ["piccadilly"], stops: ["9400ZZLUHR41"] }), statuses);
    expect(b.issues[0].confidence).toBe("confirmed");
  });

  it("classifies suspensions", () => {
    expect(assessRoute(route({ lines: ["suffragette"], mode: "overground" }), statuses).impact).toBe("suspended");
  });

  it("downgrades to possible when a leg has an undisrupted alternative service", () => {
    const bus = [line("11", [entry("Minor Delays")], "bus"), line("211", [entry("Good Service")], "bus")];
    const a = assessRoute(route({ lines: ["11", "211"], mode: "bus" }), bus);
    expect(a.impact).toBe("possible");
    expect(a.issues[0].explanation).toMatch(/another service/);
  });

  it("returns unable to check when status couldn't be retrieved", () => {
    const a = assessRoute(route({ lines: ["district"] }), null);
    expect(a.impact).toBe("unknown");
    expect(a.missingLineIds).toEqual(["district"]);
  });

  it("returns unable to check when a used line has no status and nothing else is wrong", () => {
    const a = assessRoute(route({ lines: ["victoria"] }, { lines: ["mystery"] }), statuses);
    expect(a.impact).toBe("unknown");
    expect(a.missingLineIds).toEqual(["mystery"]);
  });

  it("ignores statuses that are not currently valid", () => {
    const s = [line("jubilee", [entry("Planned Closure", { isNow: false }), entry("Good Service")])];
    expect(assessRoute(route({ lines: ["jubilee"] }), s).impact).toBe("good");
  });

  it("keeps station information as notes and planner alerts as possible impact, deduplicated", () => {
    const r = route({ lines: ["victoria"] }, { lines: ["victoria"] });
    const notice = { category: "PlannedWork", type: "stopInfo", description: "Reduced escalator service" };
    r.legs[0].disruptions = [{ category: "Information", type: "stopInfo", description: "No step-free access" }, notice];
    r.legs[1].disruptions = [notice, { category: "RealTime", type: "lineInfo", description: "dup of line status" }];
    const a = assessRoute(r, statuses);
    expect(a.notes).toEqual(["No step-free access"]);
    expect(a.issues).toHaveLength(1);
    expect(a.issues[0]).toMatchObject({ source: "journey-planner", impact: "possible", statusDescription: "Station notice" });
  });

  it("treats walking-only routes as having no service status", () => {
    const a = assessRoute(route("walk"), statuses);
    expect(a.impact).toBe("good");
    expect(a.headline).toBe("Walking route");
    expect(lineIdsForRoute(route("walk"))).toEqual([]);
  });
});
