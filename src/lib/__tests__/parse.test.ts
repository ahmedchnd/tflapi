import { describe, expect, it } from "vitest";
import statusFixture from "@/lib/tfl/fixtures/status.json";
import journeyFixture from "@/lib/tfl/fixtures/journeys/1000023_1000077.json";
import arrivalsFixture from "@/lib/tfl/fixtures/arrivals-940GZZLUWLO.json";
import stopFixture from "@/lib/tfl/fixtures/stop-HUBWAT.json";
import searchFixture from "@/lib/tfl/fixtures/search.json";
import {
  parseArrivals, parseDisambiguation, parseItinerary, parseLineStatuses, parseStopDetail, parseStopSearch, ParseError,
} from "@/lib/tfl/parse";

describe("TfL response parsing (recorded real responses)", () => {
  it("parses line status and preserves TfL wording", () => {
    const lines = parseLineStatuses(statusFixture);
    const district = lines.find((l) => l.lineId === "district")!;
    expect(district.statuses[0].description).toBe("Severe Delays");
    expect(district.worstLevel).toBe("major");
    expect(district.statuses[0].reason).toMatch(/District Line/);
    expect(lines.find((l) => l.lineId === "victoria")!.worstLevel).toBe("good");
  });

  it("parses journey options with lines, stops, changes and walking", () => {
    const { options } = parseItinerary(journeyFixture);
    expect(options.length).toBeGreaterThan(0);
    const o = options[0];
    expect(o.lineIds).toContain("northern");
    expect(o.changes).toBe(1);
    expect(o.legs[0].stops[0].id).toMatch(/^940G/);
    expect(new Set(options.map((x) => x.id)).size).toBe(options.length);
  });

  it("parses arrivals sorted by time and stop details with arrival children", () => {
    const a = parseArrivals(arrivalsFixture);
    expect(a.length).toBeGreaterThan(0);
    expect(a[0].timeToStationSeconds).toBeLessThanOrEqual(a[a.length - 1].timeToStationSeconds);
    const d = parseStopDetail(stopFixture);
    expect(d.stop.id).toBe("HUBWAT");
    expect(d.arrivalStops[0].id).toBe("940GZZLUWLO");
  });

  it("parses search results into planner locations", () => {
    const l = parseStopSearch({ matches: searchFixture });
    const w = l.find((x) => x.stopId === "HUBWAT")!;
    expect(w).toMatchObject({ plannerId: "1000254", kind: "stop", name: "Waterloo" });
  });
});

describe("parsing tolerates missing and unexpected fields", () => {
  it("skips malformed lines and handles null statuses", () => {
    const lines = parseLineStatuses([{ id: "x", name: null, lineStatuses: null }, { nope: 1 }, "junk"]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ lineId: "x", lineName: "x", worstLevel: "unknown", statuses: [] });
  });

  it("handles unknown severities and missing reasons", () => {
    const [l] = parseLineStatuses([{ id: "y", lineStatuses: [{ statusSeverityDescription: "Brand New Thing" }] }]);
    expect(l.statuses[0]).toMatchObject({ level: "unknown", isNow: true, reason: undefined });
  });

  it("treats future-only validity periods as not current", () => {
    const [l] = parseLineStatuses([
      { id: "z", lineStatuses: [{ statusSeverityDescription: "Planned Closure", validityPeriods: [{ isNow: false }] }] },
    ]);
    expect(l.statuses[0].isNow).toBe(false);
    expect(l.worstLevel).toBe("good");
  });

  it("drops legs without a mode and journeys without legs", () => {
    const { options } = parseItinerary({ journeys: [{ legs: [{ duration: 3 }] }, { duration: 5, legs: [{ mode: { id: "walking" }, duration: 5 }] }] });
    expect(options).toHaveLength(1);
    expect(options[0]).toMatchObject({ lineIds: [], changes: 0, walkingMinutes: 5 });
  });

  it("drops arrivals without a time", () => {
    expect(parseArrivals([{ id: "1", lineId: "x" }, { id: "2", lineId: "x", timeToStation: 60 }])).toHaveLength(1);
  });

  it("parses disambiguation", () => {
    const d = parseDisambiguation({
      fromLocationDisambiguation: { matchStatus: "list", disambiguationOptions: [{ parameterValue: "51.1,-0.1", place: { commonName: "Brixton" } }] },
      toLocationDisambiguation: { matchStatus: "identified" },
    });
    expect(d.from![0].location).toMatchObject({ plannerId: "51.1,-0.1", name: "Brixton" });
    expect(d.to).toBeNull();
  });

  it("throws ParseError for the wrong top-level shape", () => {
    expect(() => parseLineStatuses({})).toThrow(ParseError);
    expect(() => parseArrivals(null)).toThrow(ParseError);
    expect(() => parseStopSearch("x")).toThrow(ParseError);
  });
});
