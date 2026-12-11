import { describe, expect, it } from "vitest";

import {
  formatDuration,
  formatKg,
  formatTargetSummary,
  formatUpcomingDayFr,
} from "@/components/fitness/fitness-format";
import { targetSummaryParts } from "@/domain/fitness/target-summary";

/** T1940: target summaries (FR-010, FR-040). */

const reps = { loadType: "external", measure: "reps" } as const;

describe("formatTargetSummary", () => {
  it.each([
    ["fixed reps", { sets: 3, reps: 15 }, { loadType: "bodyweight", measure: "reps" }, "3 × 15"],
    [
      "a range and a weight",
      { sets: 3, reps: 8, repsMax: 12, loadKg: 60 },
      reps,
      "3 × 8–12 · 60 kg",
    ],
    ["a weight alone", { loadKg: 62.5 }, reps, "62,5 kg"],
    [
      "a duration",
      { sets: 3, durationSeconds: 45 },
      { loadType: "bodyweight", measure: "time" },
      "3 × 45 s",
    ],
    [
      "a long duration",
      { sets: 2, durationSeconds: 90 },
      { loadType: "none", measure: "time" },
      "2 × 1 min 30",
    ],
    [
      "added weight",
      { sets: 3, reps: 10, loadKg: 5 },
      { loadType: "bodyweight", measure: "reps" },
      "3 × 10 · lest 5 kg",
    ],
    [
      "assistance",
      { sets: 3, reps: 8, loadKg: 20 },
      { loadType: "assisted", measure: "reps" },
      "3 × 8 · assistance 20 kg",
    ],
    ["reps with no set count", { reps: 12 }, reps, "12 rép."],
    ["a range with no set count", { reps: 8, repsMax: 12 }, reps, "8–12 rép."],
    ["sets alone", { sets: 4 }, reps, "4 séries"],
    ["one set", { sets: 1 }, reps, "1 série"],
    ["no target", {}, reps, ""],
    [
      "a weight on an exercise without load",
      { sets: 3, loadKg: 20 },
      { loadType: "none", measure: "time" },
      "3 séries",
    ],
  ] as const)("%s", (_label, target, kind, expected) => {
    expect(formatTargetSummary(target, kind)).toBe(expected);
  });

  it("adds the rest as information when asked", () => {
    expect(
      formatTargetSummary({ sets: 3, reps: 8, repsMax: 12, loadKg: 60, restSeconds: 120 }, reps, {
        withRest: true,
      }),
    ).toBe("3 × 8–12 · 60 kg · repos 2 min");
    expect(formatTargetSummary({ sets: 3, reps: 8, restSeconds: 120 }, reps)).toBe("3 × 8");
  });
});

describe("formatDuration and formatKg", () => {
  it.each([
    [45, "45 s"],
    [60, "1 min"],
    [90, "1 min 30"],
    [125, "2 min 05"],
    [3600, "60 min"],
  ])("%i s → %s", (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });

  it("writes kilograms with a French decimal comma", () => {
    expect(formatKg(62.5)).toBe("62,5 kg");
    expect(formatKg(1.25)).toBe("1,25 kg");
    expect(formatKg(60)).toBe("60 kg");
  });
});

describe("formatUpcomingDayFr", () => {
  it("names today, tomorrow, then the weekday and date", () => {
    expect(formatUpcomingDayFr("2026-12-10", "2026-12-10")).toBe("Aujourd'hui");
    expect(formatUpcomingDayFr("2026-12-11", "2026-12-10")).toBe("Demain");
    expect(formatUpcomingDayFr("2026-12-12", "2026-12-10")).toBe("Samedi 12 déc.");
  });
});

describe("targetSummaryParts", () => {
  it("leaves the weight out for an exercise without load", () => {
    expect(
      targetSummaryParts({ sets: 3, loadKg: 10 }, { loadType: "none", measure: "reps" }),
    ).toEqual({
      volume: { kind: "sets", sets: 3 },
      load: null,
      restSeconds: null,
    });
  });
});
