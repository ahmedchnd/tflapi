import { describe, expect, it } from "vitest";
import { rankOptions } from "@/lib/domain/alternatives";
import { assessRoute, routeFromOption } from "@/lib/domain/matching";
import type { RouteOption } from "@/lib/domain/types";
import { entry, line } from "./helpers";

function option(id: string, lines: string[], duration: number, walking: number): RouteOption {
  return {
    id,
    durationMinutes: duration,
    walkingMinutes: walking,
    lineIds: lines,
    modes: ["tube"],
    changes: Math.max(0, lines.length - 1),
    legs: lines.map((l) => ({
      mode: "tube", isWalking: false, lineIds: [l], lineNames: [l], summary: l,
      from: { name: "A" }, to: { name: "B" }, stops: [], directions: [], disruptions: [],
    })),
  };
}

const statuses = [line("district", [entry("Severe Delays")]), line("northern", [entry("Good Service")]), line("victoria", [entry("Good Service")])];
const opts = [option("a", ["district", "northern"], 15, 2), option("b", ["victoria"], 22, 6), option("c", ["district"], 18, 0)];
const assessments = Object.fromEntries(opts.map((o) => [o.id, assessRoute(routeFromOption(o), statuses)]));

describe("rankOptions", () => {
  it("ranks the least disrupted first by default, then by duration", () => {
    const r = rankOptions(opts, assessments);
    expect(r.map((x) => x.option.id)).toEqual(["b", "a", "c"]);
  });

  it("only claims avoidance when the option's lines confirm it", () => {
    const r = rankOptions(opts, assessments);
    expect(r.find((x) => x.option.id === "b")!.avoidsLineIds).toEqual(["district"]);
    expect(r.find((x) => x.option.id === "a")!.avoidsLineIds).toEqual([]);
  });

  it("explains trade-offs relative to the fastest option", () => {
    const b = rankOptions(opts, assessments).find((x) => x.option.id === "b")!;
    expect(b.tradeOffs).toContain("7 mins slower than the fastest");
    expect(b.tradeOffs).toContain("1 fewer change");
    expect(b.tradeOffs).toContain("4 mins more walking");
    expect(b.tradeOffs).toContain("Doesn't use any of the disrupted lines");
  });

  it("supports other sort orders and flags", () => {
    expect(rankOptions(opts, assessments, "duration")[0].option.id).toBe("a");
    expect(rankOptions(opts, assessments, "walking")[0].option.id).toBe("c");
    const r = rankOptions(opts, assessments);
    expect(r.find((x) => x.isFastest)!.option.id).toBe("a");
  });

  it("handles no options", () => {
    expect(rankOptions([], {})).toEqual([]);
  });
});
