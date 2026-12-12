import { describe, expect, it } from "vitest";
import type { Location } from "@/lib/domain/types";
import { addJourney, createJourneyStore, moveJourney, removeJourney, sortJourneys, togglePin, updateJourney } from "@/lib/storage/journeys";
import { memoryBackend } from "@/lib/storage/store";

const waterloo: Location = { plannerId: "1000254", name: "Waterloo", kind: "stop", stopId: "HUBWAT" };
const euston: Location = { plannerId: "1000077", name: "Euston", kind: "stop", stopId: "HUBEUS" };
const bank: Location = { plannerId: "1000013", name: "Bank", kind: "stop" };
const snapshot = { summary: "Northern", lineIds: ["northern"], modes: ["tube"], legs: [] };

describe("saved journey operations", () => {
  it("adds journeys with timestamps and allows duplicates of the same endpoints", () => {
    let l = addJourney([], { origin: waterloo, destination: euston, name: "  Work  " }, new Date("2026-01-01"), "a");
    l = addJourney(l, { origin: waterloo, destination: euston }, new Date("2026-01-02"), "b");
    expect(l).toHaveLength(2);
    expect(l[0]).toMatchObject({ id: "a", name: "Work", order: 0, createdAt: "2026-01-01T00:00:00.000Z" });
    expect(l[1].order).toBe(1);
  });

  it("rejects missing or identical endpoints", () => {
    expect(() => addJourney([], { origin: waterloo, destination: waterloo })).toThrow(/different/);
    expect(() => addJourney([], { origin: waterloo, destination: undefined as unknown as Location })).toThrow();
  });

  it("edits details and clears the saved route when endpoints change", () => {
    let l = addJourney([], { origin: waterloo, destination: euston, usualRoute: snapshot }, new Date(), "a");
    l = updateJourney(l, "a", { name: "Renamed", notes: "hi" }, new Date("2026-02-01"));
    expect(l[0]).toMatchObject({ name: "Renamed", notes: "hi", updatedAt: "2026-02-01T00:00:00.000Z" });
    expect(l[0].usualRoute).toBeDefined();
    l = updateJourney(l, "a", { destination: bank });
    expect(l[0].destination.name).toBe("Bank");
    expect(l[0].usualRoute).toBeUndefined();
  });

  it("pins, reorders within pinned groups and deletes", () => {
    let l = ["a", "b", "c"].reduce((acc, id) => addJourney(acc, { origin: waterloo, destination: euston }, new Date(), id), [] as ReturnType<typeof addJourney>);
    l = togglePin(l, "c");
    expect(sortJourneys(l).map((j) => j.id)).toEqual(["c", "a", "b"]);
    l = moveJourney(l, "b", -1);
    expect(sortJourneys(l).map((j) => j.id)).toEqual(["c", "b", "a"]);
    expect(sortJourneys(moveJourney(l, "b", -1)).map((j) => j.id)).toEqual(["c", "b", "a"]); // can't cross pinned
    l = removeJourney(l, "b");
    expect(l.map((j) => j.id).sort()).toEqual(["a", "c"]);
  });

  it("persists through the store and survives corrupt entries", () => {
    const backend = memoryBackend();
    const repo = createJourneyStore(() => backend);
    const id = repo.add({ origin: waterloo, destination: euston, name: "Work" });
    expect(createJourneyStore(() => backend).get(id)?.name).toBe("Work");
    const raw = JSON.parse(backend.read("ltc:v1:journeys")!);
    backend.write("ltc:v1:journeys", JSON.stringify([...raw, { bogus: true }]));
    expect(createJourneyStore(() => backend).list()).toHaveLength(1);
    backend.write("ltc:v1:journeys", "not json");
    expect(createJourneyStore(() => backend).list()).toEqual([]);
  });
});
