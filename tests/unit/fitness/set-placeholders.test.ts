import { describe, expect, it } from "vitest";

import type { LastPerformance } from "@/domain/fitness/last-performance";
import { placeholdersForSets, setPlaceholders } from "@/domain/fitness/set-placeholders";

/** T1924: placeholders — the target snapshot first, then last time, then the previous set. */

const last = (sets: LastPerformance["sets"]): LastPerformance => ({
  workoutId: "w",
  calendarDate: "2026-12-01",
  sameSession: true,
  sets,
});

const lastTime = last([
  { chargeKg: 60, reps: 12, done: true },
  { chargeKg: 60, reps: 12, done: true },
  { chargeKg: 60, reps: 11, done: true },
]);

const loaded = { loadType: "external" as const, measure: "reps" as const };

describe("setPlaceholders", () => {
  it("takes last time's values for the same set index when there is no target", () => {
    expect(setPlaceholders({ ...loaded, last: lastTime, setIndex: 2 })).toEqual({
      chargeKg: 60,
      reps: 11,
    });
  });

  it("puts the target snapshot first", () => {
    const placeholders = setPlaceholders({
      ...loaded,
      target: { sets: 3, reps: 10, loadKg: 62.5 },
      last: lastTime,
      setIndex: 0,
    });
    expect(placeholders).toEqual({ chargeKg: 62.5, reps: 10 });
  });

  describe("range rule", () => {
    const range = { sets: 3, reps: 8, repsMax: 12, loadKg: 60 };

    it("keeps last time's reps when inside the range at the same weight", () => {
      expect(setPlaceholders({ ...loaded, target: range, last: lastTime, setIndex: 2 }).reps).toBe(
        11,
      );
    });

    it("goes back to the bottom of the range at another weight", () => {
      const target = { ...range, loadKg: 62.5 };
      expect(setPlaceholders({ ...loaded, target, last: lastTime, setIndex: 0 })).toEqual({
        chargeKg: 62.5,
        reps: 8,
      });
    });

    it("goes back to the bottom when last time was outside the range", () => {
      const above = last([{ chargeKg: 60, reps: 13, done: true }]);
      const below = last([{ chargeKg: 60, reps: 6, done: true }]);
      expect(setPlaceholders({ ...loaded, target: range, last: above, setIndex: 0 }).reps).toBe(8);
      expect(setPlaceholders({ ...loaded, target: range, last: below, setIndex: 0 }).reps).toBe(8);
    });

    it("compares the weights last time had, with no weight target", () => {
      const target = { sets: 3, reps: 8, repsMax: 12 };
      expect(setPlaceholders({ ...loaded, target, last: lastTime, setIndex: 1 })).toEqual({
        chargeKg: 60,
        reps: 12,
      });
    });
  });

  it("gives an extra set (+ Série) the previous set's values", () => {
    const placeholders = setPlaceholders({
      ...loaded,
      target: { sets: 3, reps: 10, loadKg: 60 },
      last: lastTime,
      setIndex: 3,
      previous: { chargeKg: 62.5, reps: 9 },
    });
    expect(placeholders).toEqual({ chargeKg: 62.5, reps: 9 });
  });

  it("falls back to the previous set past last time's sets, with no target", () => {
    expect(
      setPlaceholders({
        ...loaded,
        last: lastTime,
        setIndex: 3,
        previous: { chargeKg: 60, reps: 10 },
      }),
    ).toEqual({ chargeKg: 60, reps: 10 });
    expect(setPlaceholders({ ...loaded, last: null, setIndex: 0 })).toEqual({});
  });

  it("gives a warm-up no placeholder", () => {
    expect(
      setPlaceholders({
        ...loaded,
        target: { sets: 3, reps: 10 },
        last: lastTime,
        setIndex: 0,
        warmup: true,
      }),
    ).toEqual({});
  });

  it("offers no weight for an exercise without load, and a duration for a timed one", () => {
    const run = last([{ durationSeconds: 1800, done: true }]);
    expect(setPlaceholders({ loadType: "none", measure: "time", last: run, setIndex: 0 })).toEqual({
      durationSeconds: 1800,
    });
    expect(
      setPlaceholders({
        loadType: "bodyweight",
        measure: "time",
        target: { sets: 3, durationSeconds: 45 },
        last: last([{ durationSeconds: 40, done: true }]),
        setIndex: 1,
      }),
    ).toEqual({ durationSeconds: 45 });
  });

  it("offers bodyweight reps, and the added weight only when there is one", () => {
    const pushUps = last([{ reps: 15, done: true }]);
    expect(
      setPlaceholders({ loadType: "bodyweight", measure: "reps", last: pushUps, setIndex: 0 }),
    ).toEqual({ reps: 15 });
    expect(
      setPlaceholders({
        loadType: "bodyweight",
        measure: "reps",
        target: { sets: 3, reps: 12, loadKg: 5 },
        last: pushUps,
        setIndex: 0,
      }),
    ).toEqual({ chargeKg: 5, reps: 12 });
  });

  it("offers the assistance of an assisted exercise", () => {
    expect(
      setPlaceholders({
        loadType: "assisted",
        measure: "reps",
        last: last([{ chargeKg: 20, reps: 8, done: true }]),
        setIndex: 0,
      }),
    ).toEqual({ chargeKg: 20, reps: 8 });
  });
});

describe("placeholdersForSets", () => {
  it("numbers work sets apart from warm-ups and carries a set on to the next added one", () => {
    const last: LastPerformance = {
      workoutId: "w",
      calendarDate: "2026-12-01",
      sameSession: true,
      sets: [
        { chargeKg: 60, reps: 12 },
        { chargeKg: 60, reps: 10 },
      ],
    };
    const sets = [{ warmup: true }, {}, { chargeKg: 62.5, reps: 8, done: true }, {}];
    expect(
      placeholdersForSets({
        loadType: "external",
        measure: "reps",
        sets,
        last,
        target: { sets: 2 },
      }),
    ).toEqual([
      {},
      { chargeKg: 60, reps: 12 },
      { chargeKg: 60, reps: 10 },
      { chargeKg: 62.5, reps: 8 },
    ]);
  });
});
