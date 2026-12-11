import { describe, expect, it } from "vitest";

import {
  bestSetLine,
  formatMetricValue,
  metricLabel,
  recordLabel,
  recordValue,
  setsLine,
} from "@/components/fitness/record-format";
import { doneSet } from "./fixtures";

/** T1961/T1962: how the progression page and Exercices write records, sets and values. */

const EXTERNAL = { loadType: "external", measure: "reps" } as const;
const BODYWEIGHT = { loadType: "bodyweight", measure: "reps" } as const;
const TIMED = { loadType: "bodyweight", measure: "time" } as const;
const ASSISTED = { loadType: "assisted", measure: "reps" } as const;
const NBSP = / | /gu;
const plain = (text: string) => text.replace(NBSP, " ");

const record = { calendarDate: "2026-11-03", workoutId: "w" };

describe("records", () => {
  it("names each record and writes its value", () => {
    expect(recordLabel({ kind: "e1rm" })).toBe("Max estimé");
    expect(plain(recordValue({ ...record, kind: "heaviest", value: 70, reps: 5 }))).toBe("70 kg");
    expect(plain(recordValue({ ...record, kind: "e1rm", value: 81.666 }))).toBe("81,7 kg");
    expect(plain(recordValue({ ...record, kind: "repsAtLoad", value: 12, chargeKg: 60 }))).toBe(
      "12 rép. à 60 kg",
    );
    expect(recordValue({ ...record, kind: "mostReps", value: 18 })).toBe("18 rép.");
    expect(plain(recordValue({ ...record, kind: "longestHold", value: 90 }))).toBe("1 min 30");
    expect(plain(recordValue({ ...record, kind: "leastAssistance", value: 15 }))).toBe("15 kg");
  });
});

describe("metrics", () => {
  it("labels the tabs", () => {
    expect(metricLabel("heaviest")).toBe("Charge");
    expect(metricLabel("bestReps")).toBe("Répétitions");
    expect(metricLabel("assistance")).toBe("Assistance");
  });

  it("writes a value in the metric's unit", () => {
    expect(plain(formatMetricValue("e1rm", 84.04))).toBe("84 kg");
    expect(plain(formatMetricValue("volume", 2450))).toBe("2 450 kg");
    expect(formatMetricValue("totalReps", 27)).toBe("27 rép.");
    expect(plain(formatMetricValue("duration", 45))).toBe("45 s");
  });
});

describe("setsLine: a séance of the exercise (« 3 déc. · 60 kg × 12, 12, 11 »)", () => {
  it("groups the reps by weight", () => {
    const sets = [
      doneSet({ chargeKg: 60, reps: 12 }),
      doneSet({ chargeKg: 60, reps: 12 }),
      doneSet({ chargeKg: 62.5, reps: 8 }),
    ];
    expect(plain(setsLine(sets, EXTERNAL))).toBe("60 kg × 12, 12 · 62,5 kg × 8");
    expect(plain(setsLine(sets, ASSISTED))).toBe("60 kg × 12, 12 · 62,5 kg × 8");
  });

  it("lists reps for bodyweight and durations when timed", () => {
    const reps = [
      doneSet({ chargeKg: undefined, reps: 15 }),
      doneSet({ chargeKg: undefined, reps: 12 }),
    ];
    expect(setsLine(reps, BODYWEIGHT)).toBe("15, 12 rép.");
    const holds = [
      doneSet({ chargeKg: undefined, reps: undefined, durationSeconds: 45 }),
      doneSet({ chargeKg: undefined, reps: undefined, durationSeconds: 60 }),
    ];
    expect(plain(setsLine(holds, TIMED))).toBe("45 s, 1 min");
  });

  it("writes added weight on a bodyweight exercise", () => {
    const sets = [doneSet({ chargeKg: 10, reps: 6 }), doneSet({ chargeKg: undefined, reps: 8 })];
    expect(plain(setsLine(sets, BODYWEIGHT))).toBe("10 kg × 6 · 8 rép.");
  });
});

describe("bestSetLine: an Exercices row (« 60 kg × 12 » or « 3 × 15 »)", () => {
  it("takes the heaviest set, then the most reps", () => {
    const sets = [doneSet({ chargeKg: 60, reps: 10 }), doneSet({ chargeKg: 60, reps: 12 })];
    expect(plain(bestSetLine(sets, EXTERNAL))).toBe("60 kg × 12");
  });

  it("writes equal sets as sets × reps, otherwise the best set", () => {
    const same = [1, 2, 3].map(() => doneSet({ chargeKg: undefined, reps: 15 }));
    expect(bestSetLine(same, BODYWEIGHT)).toBe("3 × 15");
    const mixed = [
      doneSet({ chargeKg: undefined, reps: 15 }),
      doneSet({ chargeKg: undefined, reps: 12 }),
    ];
    expect(bestSetLine(mixed, BODYWEIGHT)).toBe("15 rép.");
    const holds = [1, 2].map(() =>
      doneSet({ chargeKg: undefined, reps: undefined, durationSeconds: 45 }),
    );
    expect(plain(bestSetLine(holds, TIMED))).toBe("2 × 45 s");
  });

  it("is empty without a set", () => {
    expect(bestSetLine([], EXTERNAL)).toBe("");
  });
});
