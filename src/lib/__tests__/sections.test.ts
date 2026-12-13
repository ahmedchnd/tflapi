import { describe, expect, it } from "vitest";
import { legDirection, normaliseStationName, parseSections, resolveSection, type RouteSequence } from "@/lib/domain/sections";
import central from "@/lib/tfl/fixtures/sequences/central.json";
import piccadilly from "@/lib/tfl/fixtures/sequences/piccadilly.json";
import elizabeth from "@/lib/tfl/fixtures/sequences/elizabeth.json";
import bakerloo from "@/lib/tfl/fixtures/sequences/bakerloo.json";
import northern from "@/lib/tfl/fixtures/sequences/northern.json";

const seq = (s: { lineId: string; stations: RouteSequence["stations"]; orderedLineRoutes: RouteSequence["routes"] }): RouteSequence => ({
  lineId: s.lineId,
  stations: s.stations,
  routes: s.orderedLineRoutes,
});

// Real TfL reasons captured 12–13 Dec 2026.
const PICC = "Piccadilly Line: No service between Rayners Lane and Uxbridge due to shortage of available trains caused by significant leaf fall. Please use the Metropolitan line to complete your journey. GOOD SERVICE on the rest of the line.";
const CENTRAL = "CENTRAL LINE: Sunday 13 December, from 0530, no service between White City and Ealing Broadway / Northolt. Replacement buses operate.";
const CENTRAL_LIVE = "Central Line: Severe delays between North Acton and Ealing Broadway/West Ruislip and between Leytonstone and Epping/Hainault via Newbury Park due to train cancellations.";
const ELIZ = "ELIZABETH LINE: Sunday 13 December, a reduced service operates between Paddington and Heathrow Terminal 4 / Maidenhead. Two trains an hour serve Heathrow Terminal 4. Acton Main Line, Hanwell and West Ealing stations are CLOSED.";

describe("parseSections", () => {
  it("parses simple, alternative and chained sections", () => {
    expect(parseSections(PICC).sections).toEqual([{ from: ["Rayners Lane"], to: ["Uxbridge"], via: undefined, text: "between Rayners Lane and Uxbridge" }]);
    expect(parseSections(CENTRAL).sections[0]).toMatchObject({ from: ["White City"], to: ["Ealing Broadway", "Northolt"] });
    const live = parseSections(CENTRAL_LIVE).sections;
    expect(live).toHaveLength(2);
    expect(live[0]).toMatchObject({ from: ["North Acton"], to: ["Ealing Broadway", "West Ruislip"] });
    expect(live[1]).toMatchObject({ from: ["Leytonstone"], to: ["Epping", "Hainault"], via: "Newbury Park" });
  });

  it("parses closed stations", () => {
    expect(parseSections(ELIZ).closed).toEqual(["Acton Main Line", "Hanwell", "West Ealing"]);
  });

  it("ignores reasons without sections", () => {
    expect(parseSections("Minor delays due to an earlier signal failure at Whitechapel.").sections).toEqual([]);
  });

  it("normalises names", () => {
    expect(normaliseStationName("St. James's Park Underground Station")).toBe("st jamess park");
    expect(normaliseStationName("Heathrow Airport Terminal 4")).toBe("heathrow terminal 4");
    expect(normaliseStationName("Harrow & Wealdstone")).toBe("harrow and wealdstone");
  });
});

describe("resolveSection with real route sequences", () => {
  it("resolves Rayners Lane–Uxbridge to the Uxbridge branch only", () => {
    const s = resolveSection(PICC, seq(piccadilly))!;
    expect(s.resolved).toBe(true);
    expect(s.stopIds).toContain("940GZZLURYL"); // Rayners Lane
    expect(s.stopIds).toContain("940GZZLUUXB"); // Uxbridge
    expect(s.stopIds).not.toContain("940GZZLUHR4"); // Heathrow branch unaffected
    expect(s.stopIds).not.toContain("940GZZLUKSX"); // central section unaffected
  });

  it("resolves alternative end points onto both branches", () => {
    const s = resolveSection(CENTRAL, seq(central))!;
    expect(s.resolved).toBe(true);
    expect(s.stopIds).toEqual(expect.arrayContaining(["940GZZLUWCY", "940GZZLUEBY", "940GZZLUNHT"]));
    expect(s.stopIds).not.toContain("940GZZLUOXC"); // Oxford Circus
  });

  it("respects 'via' to pick the right branch", () => {
    const s = resolveSection(CENTRAL_LIVE, seq(central))!;
    expect(s.resolved).toBe(true);
    expect(s.stopIds).toContain("940GZZLUNBP"); // Newbury Park
    expect(s.stopIds).not.toContain("940GZZLURVY"); // Roding Valley (Woodford loop)
  });

  it("resolves Heathrow wording differences and closed stations", () => {
    const s = resolveSection(ELIZ, seq(elizabeth))!;
    expect(s.resolved).toBe(true);
    expect(s.closedNames).toEqual(expect.arrayContaining(["Acton Main Line", "Hanwell"]));
    expect(s.closedStopIds.length).toBeGreaterThanOrEqual(2);
  });

  it("stays unresolved when a name isn't on the line", () => {
    const s = resolveSection("Severe delays between Atlantis and Uxbridge.", seq(piccadilly))!;
    expect(s.resolved).toBe(false);
    expect(s.stopIds).toEqual([]);
  });
});

describe("legDirection", () => {
  it("matches TfL arrival directions", () => {
    // Bakerloo northbound from Waterloo → Embankment is "outbound" in arrivals data.
    expect(legDirection(seq(bakerloo), "940GZZLUWLO", "940GZZLUEMB")).toBe("outbound");
    expect(legDirection(seq(bakerloo), "940GZZLUEMB", "940GZZLUWLO")).toBe("inbound");
    expect(legDirection(seq(northern), "940GZZLUWLO", "940GZZLUEMB")).toBe("outbound");
    expect(legDirection(seq(northern), "940GZZLUWLO", "nope")).toBeNull();
  });
});
