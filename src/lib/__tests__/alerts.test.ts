import { describe, expect, it } from "vitest";
import { DEFAULT_ALERT_PREFERENCES, deriveAlerts } from "@/lib/domain/alerts";
import { assessRoute } from "@/lib/domain/matching";
import { entry, line, route } from "./helpers";

const r = route({ lines: ["district"] });
const good = assessRoute(r, [line("district", [entry("Good Service")])]);
const minor = assessRoute(r, [line("district", [entry("Minor Delays", { reason: "x" })])]);
const severe = assessRoute(r, [line("district", [entry("Severe Delays", { reason: "y" })])]);
const unknown = assessRoute(r, null);
const j = (assessment: typeof good) => [{ journeyId: "j1", journeyName: "Home to Work", assessment }];

describe("deriveAlerts", () => {
  it("doesn't alert on a first good observation", () => {
    expect(deriveAlerts({}, j(good), DEFAULT_ALERT_PREFERENCES).alerts).toHaveLength(0);
  });

  it("alerts when a journey becomes affected, and not again for the same incident", () => {
    const s1 = deriveAlerts({}, j(good), DEFAULT_ALERT_PREFERENCES);
    const s2 = deriveAlerts(s1.next, j(minor), DEFAULT_ALERT_PREFERENCES);
    expect(s2.alerts).toHaveLength(1);
    expect(s2.alerts[0].kind).toBe("affected");
    const s3 = deriveAlerts(s2.next, j(minor), DEFAULT_ALERT_PREFERENCES);
    expect(s3.alerts).toHaveLength(0);
  });

  it("alerts on escalation to major and on improvement", () => {
    const s1 = deriveAlerts({}, j(minor), DEFAULT_ALERT_PREFERENCES);
    const s2 = deriveAlerts(s1.next, j(severe), DEFAULT_ALERT_PREFERENCES);
    expect(s2.alerts[0].kind).toBe("major");
    const s3 = deriveAlerts(s2.next, j(good), DEFAULT_ALERT_PREFERENCES);
    expect(s3.alerts[0].kind).toBe("improved");
  });

  it("ignores 'unable to check' so API failures don't look like changes", () => {
    const s1 = deriveAlerts({}, j(minor), DEFAULT_ALERT_PREFERENCES);
    const s2 = deriveAlerts(s1.next, j(unknown), DEFAULT_ALERT_PREFERENCES);
    expect(s2.alerts).toHaveLength(0);
    expect(s2.next).toEqual(s1.next);
    expect(deriveAlerts(s2.next, j(minor), DEFAULT_ALERT_PREFERENCES).alerts).toHaveLength(0);
  });

  it("respects preferences but still tracks state", () => {
    const off = { ...DEFAULT_ALERT_PREFERENCES, enabled: false };
    const s = deriveAlerts({}, j(severe), off);
    expect(s.alerts).toHaveLength(0);
    expect(s.next.j1.impact).toBe("major");
    expect(deriveAlerts({}, j(minor), { ...DEFAULT_ALERT_PREFERENCES, onAffected: false }).alerts).toHaveLength(0);
  });
});
