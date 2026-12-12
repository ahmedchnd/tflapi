/**
 * Integration tests: service functions and API route handlers running
 * against a mocked TfL API (recorded real responses), no network.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { NextRequest } from "next/server";
import journeyFixture from "@/lib/tfl/fixtures/journeys/1000023_1000077.json";
import statusFixture from "@/lib/tfl/fixtures/status.json";
import arrivalsFixture from "@/lib/tfl/fixtures/arrivals-940GZZLUWLO.json";
import stopFixture from "@/lib/tfl/fixtures/stop-HUBWAT.json";
import { cache } from "@/lib/tfl/cache";
import { getArrivalsBoard, getStatusByLineIds, planJourney, searchLocations } from "@/lib/tfl/service";
import { GET as journeyGET } from "@/app/api/journey/route";
import { GET as statusGET } from "@/app/api/status/route";

type Handler = (url: URL) => Response | Promise<Response>;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function mockTfl(handler: Handler) {
  const fn = vi.fn(async (input: URL | RequestInfo) => handler(new URL(String(input))));
  vi.stubGlobal("fetch", fn);
  return fn;
}

function statusFor(url: URL) {
  const ids = decodeURIComponent(url.pathname.split("/")[2]).split(",");
  return json((statusFixture as Array<{ id: string }>).filter((l) => ids.includes(l.id)));
}

beforeEach(() => {
  cache.clear();
  delete process.env.DEMO_MODE;
});
afterEach(() => vi.unstubAllGlobals());

describe("service layer with mocked TfL", () => {
  it("plans a journey and caches the result", async () => {
    const f = mockTfl(() => json(journeyFixture));
    const a = await planJourney({ from: "1000023", to: "1000077" });
    const b = await planJourney({ from: "1000023", to: "1000077" });
    expect(a.data.kind).toBe("options");
    expect(b.data).toEqual(a.data);
    expect(f).toHaveBeenCalledTimes(1);
    expect(String(f.mock.calls[0][0])).toContain("/Journey/JourneyResults/1000023/to/1000077");
  });

  it("returns disambiguation for HTTP 300", async () => {
    mockTfl(() =>
      json({ fromLocationDisambiguation: { matchStatus: "list", disambiguationOptions: [{ parameterValue: "51.46,-0.11", place: { commonName: "Brixton" } }] } }, 300),
    );
    const r = await planJourney({ from: "brixton", to: "1000077" });
    expect(r.data.kind).toBe("ambiguous");
  });

  it("fetches status for specific lines", async () => {
    mockTfl(statusFor);
    const r = await getStatusByLineIds(["northern", "district"]);
    expect(r.data.map((l) => l.lineId).sort()).toEqual(["district", "northern"]);
  });

  it("builds an arrivals board from a hub's child stops, tolerating partial failures", async () => {
    mockTfl((url) => {
      if (url.pathname === "/StopPoint/HUBWAT") return json(stopFixture);
      if (url.pathname === "/StopPoint/940GZZLUWLO/Arrivals") return json(arrivalsFixture);
      return json({}, 500);
    });
    const r = await getArrivalsBoard("HUBWAT");
    expect(r.data.arrivals.length).toBeGreaterThan(0);
    expect(r.data.failedStopIds.length).toBeGreaterThan(0);
  }, 20_000);

  it("adds a postcode suggestion alongside stop results", async () => {
    mockTfl(() => json({ matches: [] }));
    const r = await searchLocations("sw1a 1aa");
    expect(r.data[0]).toMatchObject({ kind: "postcode", name: "SW1A 1AA", plannerId: "SW1A1AA" });
  });
});

describe("API routes with mocked TfL", () => {
  it("GET /api/journey returns options with disruption assessments", async () => {
    mockTfl((url) => (url.pathname.startsWith("/Journey") ? json(journeyFixture) : statusFor(url)));
    const res = await journeyGET(new NextRequest("http://localhost/api/journey?from=1000023&to=1000077"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.meta.source).toBe("tfl");
    const first = body.data.options[0];
    const assessment = body.data.assessments[first.id];
    expect(first.lineIds).toEqual(expect.arrayContaining(["northern"]));
    // The fixture has Severe Delays on the District line; options using it must be flagged, others not.
    for (const o of body.data.options) {
      const a = body.data.assessments[o.id];
      const usesDistrict = o.lineIds.includes("district");
      expect(a.issues.some((i: { lineId: string }) => i.lineId === "district")).toBe(usesDistrict);
    }
    expect(assessment).toBeDefined();
  });

  it("still returns options as 'unable to check' when line status fails", async () => {
    mockTfl((url) => (url.pathname.startsWith("/Journey") ? json(journeyFixture) : json({}, 503)));
    const res = await journeyGET(new NextRequest("http://localhost/api/journey?from=1000023&to=1000077"));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.meta.warnings[0]).toMatch(/couldn't be loaded/);
    expect(Object.values(body.data.assessments).every((a) => (a as { impact: string }).impact === "unknown")).toBe(true);
  }, 20_000);

  it("maps TfL timeouts to a 504 error envelope, distinct from disruption", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(Object.assign(new Error("t"), { name: "TimeoutError" })));
    const res = await statusGET(new NextRequest("http://localhost/api/status?modes=tube"));
    expect(res.status).toBe(504);
    expect((await res.json()).error.code).toBe("TIMEOUT");
  }, 20_000);

  it("rejects invalid input", async () => {
    const res = await journeyGET(new NextRequest("http://localhost/api/journey?from=<script>&to=1"));
    expect(res.status).toBe(422);
    expect((await res.json()).error.code).toBe("INVALID_LOCATION");
    const s = await statusGET(new NextRequest("http://localhost/api/status?modes=spaceship"));
    expect(s.status).toBe(400);
  });

  it("serves labelled demo data in demo mode without calling TfL", async () => {
    process.env.DEMO_MODE = "true";
    const f = mockTfl(() => json({}, 500));
    const res = await statusGET(new NextRequest("http://localhost/api/status?modes=tube"));
    const body = await res.json();
    expect(body.meta.source).toBe("demo");
    expect(body.data.length).toBeGreaterThan(5);
    expect(f).not.toHaveBeenCalled();
  });
});
