import { describe, expect, it } from "vitest";

import { lastPerformance } from "@/domain/fitness/last-performance";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import {
  doneSet,
  legacySet,
  loggedExercise,
  loggedFromRow,
  rangeTemplateRow,
  uuid,
  warmupSet,
  workoutLog,
} from "./fixtures";

/** T1924: « Précédent » — the same séance's row first, then any workout (FR-022). */

const templateId = uuid();
const row = rangeTemplateRow();
const bench = row.exerciseId;

function fromSession(
  date: string,
  sets: Parameters<typeof loggedFromRow>[1],
  patch: Partial<FitnessWorkoutLog> = {},
) {
  return workoutLog({
    sessionTemplateId: templateId,
    calendarDate: date,
    loggedExercises: [loggedFromRow(row, sets)],
    ...patch,
  });
}

function free(date: string, sets: Parameters<typeof loggedFromRow>[1]) {
  return workoutLog({
    calendarDate: date,
    loggedExercises: [loggedExercise({ exerciseId: bench, sets })],
  });
}

const query = { exerciseId: bench, templateExerciseKey: row.key, sessionTemplateId: templateId };

describe("lastPerformance", () => {
  it("prefers the same séance's row, even when another workout did the exercise later", () => {
    const own = fromSession("2026-12-01", [doneSet({ chargeKg: 60, reps: 12 })]);
    const later = free("2026-12-05", [doneSet({ chargeKg: 40, reps: 15 })]);

    const last = lastPerformance({ logs: [later, own], ...query });

    expect(last).toMatchObject({
      workoutId: own.id,
      calendarDate: "2026-12-01",
      sameSession: true,
    });
    expect(last?.sets).toEqual([{ chargeKg: 60, reps: 12, done: true }]);
  });

  it("falls back to any workout when the séance never did it", () => {
    const other = free("2026-12-05", [doneSet({ chargeKg: 40, reps: 15 })]);
    const last = lastPerformance({ logs: [other], ...query });
    expect(last).toMatchObject({ workoutId: other.id, sameSession: false });
  });

  it("takes the newest occurrence", () => {
    const older = fromSession("2026-11-20", [doneSet({ reps: 8 })]);
    const newer = fromSession("2026-12-01", [doneSet({ reps: 10 })]);
    expect(lastPerformance({ logs: [older, newer], ...query })?.workoutId).toBe(newer.id);
  });

  it("matches the work sets only, in order: warm-ups and unvalidated sets are left out", () => {
    const log = fromSession("2026-12-01", [
      warmupSet(),
      doneSet({ reps: 12 }),
      { reps: 9, chargeKg: 60, done: false },
      doneSet({ reps: 11 }),
    ]);
    expect(lastPerformance({ logs: [log], ...query })?.sets.map((set) => set.reps)).toEqual([
      12, 11,
    ]);
  });

  it("reads legacy sets by their values", () => {
    const log = workoutLog({
      sessionTemplateId: templateId,
      loggedExercises: [
        loggedExercise({
          exerciseId: bench,
          sets: [legacySet({ reps: 10 }), { distanceNote: "x" }],
        }),
      ],
    });
    const last = lastPerformance({ logs: [log], ...query });
    expect(last).toMatchObject({ sameSession: true });
    expect(last?.sets).toHaveLength(1);
  });

  it.each([
    ["the workout being logged", { id: "current" }],
    ["a deleted workout", { deletedAt: "2026-12-02T10:00:00.000Z" }],
    ["a workout in progress", { status: "in_progress" as const, completedAt: null }],
    ["an abandoned workout", { status: "abandoned" as const }],
  ])("ignores %s", (_label, patch) => {
    const log = fromSession("2026-12-01", [doneSet()], patch);
    expect(lastPerformance({ logs: [log], ...query, excludeWorkoutId: "current" })).toBeNull();
  });

  it("skips an occurrence with no work set", () => {
    const empty = fromSession("2026-12-03", [warmupSet(), { reps: 12, done: false }]);
    const before = fromSession("2026-12-01", [doneSet({ reps: 12 })]);
    expect(lastPerformance({ logs: [empty, before], ...query })?.workoutId).toBe(before.id);
  });

  it("keeps two rows of the same exercise apart by their keys", () => {
    const heavy = rangeTemplateRow();
    const light = rangeTemplateRow();
    const log = workoutLog({
      sessionTemplateId: templateId,
      loggedExercises: [
        loggedFromRow(heavy, [doneSet({ chargeKg: 80, reps: 5 })]),
        loggedFromRow(light, [doneSet({ chargeKg: 50, reps: 12 })]),
      ],
    });
    const lightLast = lastPerformance({
      logs: [log],
      exerciseId: bench,
      templateExerciseKey: light.key,
      sessionTemplateId: templateId,
    });
    expect(lightLast?.sets[0]?.chargeKg).toBe(50);
  });

  it("matches a legacy log of the same séance by its first exercise with that id", () => {
    const legacy = workoutLog({
      sessionTemplateId: templateId,
      loggedExercises: [
        loggedExercise({ exerciseId: bench, sets: [legacySet({ reps: 7 })] }),
        loggedExercise({ exerciseId: bench, sets: [legacySet({ reps: 15 })] }),
      ],
    });
    expect(lastPerformance({ logs: [legacy], ...query })?.sets[0]?.reps).toBe(7);
  });

  it("returns null with no history", () => {
    expect(lastPerformance({ logs: [], ...query })).toBeNull();
  });
});
