import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { TtlCache } from "@/lib/tfl/cache";
import { buildUrl, tflRequest, TflError } from "@/lib/tfl/client";
import { checkRateLimit, validPlannerLocation } from "@/lib/server/api";

const noSleep = () => Promise.resolve();
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("TfL client", () => {
  it("adds the app key server-side only via query param", () => {
    process.env.TFL_APP_KEY = "secret";
    expect(buildUrl("/Line/Mode/tube/Status").searchParams.get("app_key")).toBe("secret");
    delete process.env.TFL_APP_KEY;
    expect(buildUrl("/Line/Mode/tube/Status").searchParams.has("app_key")).toBe(false);
  });

  it("retries transient errors with backoff then succeeds", async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(json(503, {})).mockResolvedValueOnce(json(429, {})).mockResolvedValueOnce(json(200, [1]));
    const sleep = vi.fn(noSleep);
    const r = await tflRequest("/x", {}, { fetchImpl, sleep, retries: 2 });
    expect(r.body).toEqual([1]);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("gives up after retries with a typed error", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(429, {}));
    await expect(tflRequest("/x", {}, { fetchImpl, sleep: noSleep, retries: 1 })).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("treats TfL's 429 'Invalid app_key' reply as a non-retryable key error", async () => {
    const f = vi.fn().mockResolvedValue(new Response("Invalid app_key is provided.", { status: 429 }));
    await expect(tflRequest("/x", {}, { fetchImpl: f, sleep: noSleep, retries: 2 })).rejects.toMatchObject({ code: "INVALID_KEY" });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("maps timeouts and does not retry 404", async () => {
    const timeout = Object.assign(new Error("t"), { name: "TimeoutError" });
    await expect(tflRequest("/x", {}, { fetchImpl: vi.fn().mockRejectedValue(timeout), sleep: noSleep, retries: 1 })).rejects.toMatchObject({ code: "TIMEOUT" });
    const f404 = vi.fn().mockResolvedValue(json(404, {}));
    await expect(tflRequest("/x", {}, { fetchImpl: f404, sleep: noSleep })).rejects.toBeInstanceOf(TflError);
    expect(f404).toHaveBeenCalledTimes(1);
  });

  it("returns accepted non-2xx statuses such as 300 disambiguation", async () => {
    const r = await tflRequest("/x", {}, { fetchImpl: vi.fn().mockResolvedValue(json(300, { a: 1 })), acceptStatuses: [300] });
    expect(r.status).toBe(300);
  });
});

describe("TtlCache", () => {
  it("dedupes concurrent loads and serves fresh values from cache", async () => {
    const c = new TtlCache();
    let t = 0;
    const loader = vi.fn(async () => "v");
    const [a, b] = await Promise.all([c.get("k", loader, { ttlMs: 100, now: () => t }), c.get("k", loader, { ttlMs: 100, now: () => t })]);
    expect(a.value).toBe("v");
    expect(b.value).toBe("v");
    expect(loader).toHaveBeenCalledTimes(1);
    t = 50;
    expect((await c.get("k", loader, { ttlMs: 100, now: () => t })).fromCache).toBe(true);
  });

  it("serves stale data when a refresh fails within the stale window, then gives up", async () => {
    const c = new TtlCache();
    let t = 0;
    await c.get("k", async () => "old", { ttlMs: 10, staleMs: 100, now: () => t });
    t = 50;
    const r = await c.get("k", async () => { throw new Error("down"); }, { ttlMs: 10, staleMs: 100, now: () => t });
    expect(r).toMatchObject({ value: "old", stale: true });
    t = 500;
    await expect(c.get("k", async () => { throw new Error("down"); }, { ttlMs: 10, staleMs: 100, now: () => t })).rejects.toThrow("down");
  });
});

describe("API guards", () => {
  it("rate limits per client", () => {
    process.env.API_RATE_LIMIT_PER_MINUTE = "2";
    expect(checkRateLimit("t1", 1, 0).ok).toBe(true);
    expect(checkRateLimit("t1", 1, 0).ok).toBe(true);
    const r = checkRateLimit("t1", 1, 0);
    expect(r.ok).toBe(false);
    expect(r.retryAfterS).toBeGreaterThan(0);
    expect(checkRateLimit("t1", 1, 60_000).ok).toBe(true);
    delete process.env.API_RATE_LIMIT_PER_MINUTE;
  });

  it("validates planner locations", () => {
    expect(validPlannerLocation("1000254", "from")).toBe("1000254");
    expect(validPlannerLocation("51.50,-0.12", "from")).toBe("51.50,-0.12");
    expect(() => validPlannerLocation("", "from")).toThrow();
    expect(() => validPlannerLocation("../etc", "from")).toThrow();
    expect(() => validPlannerLocation("40.7,-74.0", "from")).toThrow(/outside/);
  });
});
