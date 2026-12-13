import { describe, expect, it } from "vitest";
import { describeSchedule, londonToUtc, nextOccurrence, occurrences, plannerDateTime, upNextAt } from "@/lib/domain/schedule";

const weekdays = { days: [1, 2, 3, 4, 5], time: "08:15" };

describe("schedule (London time)", () => {
  it("converts London wall-clock time across GMT and BST", () => {
    expect(londonToUtc(2026, 12, 14, 8, 15).toISOString()).toBe("2026-12-14T08:15:00.000Z"); // GMT
    expect(londonToUtc(2026, 7, 14, 8, 15).toISOString()).toBe("2026-07-14T07:15:00.000Z"); // BST
  });

  it("finds the next weekday trip, skipping the weekend", () => {
    // Saturday 12 Dec 2026, 22:00 → next is Monday 14 Dec 08:15
    expect(nextOccurrence(weekdays, new Date("2026-12-12T22:00:00Z"))?.toISOString()).toBe("2026-12-14T08:15:00.000Z");
  });

  it("lists trips inside a window", () => {
    const trips = occurrences(weekdays, new Date("2026-12-17T12:00:00Z"), new Date("2026-12-18T11:59:00Z"));
    expect(trips.map((d) => d.toISOString())).toEqual(["2026-12-18T08:15:00.000Z"]);
  });

  it("is 'up next' from 90 min before until 20 min after", () => {
    const at = (iso: string) => upNextAt(weekdays, new Date(iso))?.toISOString();
    expect(at("2026-12-14T06:50:00Z")).toBe("2026-12-14T08:15:00.000Z");
    expect(at("2026-12-14T08:30:00Z")).toBe("2026-12-14T08:15:00.000Z");
    expect(at("2026-12-14T06:30:00Z")).toBeUndefined();
    expect(at("2026-12-14T08:40:00Z")).toBeUndefined();
    expect(upNextAt(undefined)).toBeUndefined();
  });

  it("describes schedules and planner parameters", () => {
    expect(describeSchedule(weekdays)).toBe("Weekdays · 08:15");
    expect(describeSchedule({ days: [6, 7], time: "10:00" })).toBe("Weekends · 10:00");
    expect(describeSchedule({ days: [1, 3], time: "07:05" })).toBe("Mon, Wed · 07:05");
    expect(plannerDateTime(new Date("2026-07-14T07:15:00Z"))).toEqual({ date: "20260714", time: "0815" });
  });
});
