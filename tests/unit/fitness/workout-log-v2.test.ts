import { describe, expect, it } from "vitest";

import { sanitizeLoggedExercises } from "@/domain/fitness/field-input";
import {
  fitnessWorkoutLogSchema,
  fitnessWorkoutLogToWire,
  isPerformedSet,
  isWorkSet,
  loggedExerciseSchema,
  validateLoggedExercises,
  wireToFitnessWorkoutLog,
  workSets,
  type LoggedExercise,
} from "@/domain/fitness/workout-log";
import {
  doneSet,
  emptySet,
  legacySet,
  loggedExercise,
  uuid,
  warmupSet,
  workoutLog,
} from "./fixtures";

/** T1915: done / warm-up sets, the legacy performed rule, snapshots and day notes. */

describe("performed and work sets", () => {
  it.each([
    ["a validated set", doneSet(), true, true],
    ["a validated warm-up", warmupSet(), true, false],
    ["a legacy set with reps", legacySet({ chargeKg: undefined }), true, true],
    ["a legacy set with a weight only", { chargeKg: 40 }, true, true],
    ["a legacy set with a duration", { durationSeconds: 45 }, true, true],
    ["an empty set", emptySet(), false, false],
    ["a set with only a note", { distanceNote: "5 km" }, false, false],
    ["a set un-validated (✓ tapped again)", { reps: 12, chargeKg: 60, done: false }, false, false],
    ["a validated set with no value", { done: true }, true, true],
  ])("%s", (_label, set, performed, work) => {
    expect(isPerformedSet(set)).toBe(performed);
    expect(isWorkSet(set)).toBe(work);
  });

  it("lists the work sets of an exercise in order", () => {
    const exercise = loggedExercise({
      sets: [
        warmupSet(),
        doneSet({ reps: 12 }),
        emptySet(),
        legacySet({ reps: 10 }),
        doneSet({ reps: 9 }),
      ],
    });
    expect(workSets(exercise).map((set) => set.reps)).toEqual([12, 10, 9]);
  });
});

describe("logged exercise v2 fields", () => {
  const key = uuid();

  it("accepts a snapshot, a template row key and a day note", () => {
    const exercise = loggedExercise({
      templateExerciseKey: key,
      target: { sets: 3, reps: 8, repsMax: 12, loadKg: 60, restSeconds: 120 },
      note: "Banc cran 2",
    });
    expect(loggedExerciseSchema.safeParse(exercise).success).toBe(true);
    expect(loggedExerciseSchema.safeParse({ ...exercise, templateExerciseKey: null }).success).toBe(
      true,
    );
  });

  it.each([
    ["a note over 500 characters", { note: "x".repeat(501) }],
    ["a snapshot range 12–8", { target: { reps: 12, repsMax: 8 } }],
    ["a snapshot weight over 1 000 kg", { target: { loadKg: 1001 } }],
    ["a snapshot rest over 15 min", { target: { restSeconds: 901 } }],
    ["a key that is not a uuid", { templateExerciseKey: "row-1" }],
    ["a done flag that is not a boolean", { sets: [{ reps: 3, done: "yes" }] }],
  ])("refuses %s", (_label, patch) => {
    expect(loggedExerciseSchema.safeParse(loggedExercise(patch as never)).success).toBe(false);
  });

  it("round-trips through the wire", () => {
    const log = workoutLog({
      loggedExercises: [
        loggedExercise({
          templateExerciseKey: key,
          target: { sets: 3, reps: 15 },
          note: "Mains larges",
          sets: [warmupSet(), doneSet(), { reps: 13, done: true, rpe: 9 }],
        }),
      ],
    });
    expect(fitnessWorkoutLogSchema.safeParse(log).success).toBe(true);
    expect(wireToFitnessWorkoutLog(fitnessWorkoutLogToWire(log, null))).toEqual(log);
  });

  it("drops an invalid day note or snapshot on save and keeps the sets (A1 sanitizer)", () => {
    const exercises = [
      loggedExercise({
        note: "x".repeat(501),
        target: { reps: 12, repsMax: 8 },
        templateExerciseKey: key,
        sets: [doneSet({ rpe: 11 })],
      }),
    ] as LoggedExercise[];
    expect(validateLoggedExercises(exercises)).not.toBeNull();
    const clean = sanitizeLoggedExercises(exercises);
    expect(validateLoggedExercises(clean)).toBeNull();
    expect(clean[0]).not.toHaveProperty("note");
    expect(clean[0]).not.toHaveProperty("target");
    expect(clean[0]!.templateExerciseKey).toBe(key);
    expect(clean[0]!.sets).toEqual([{ reps: 12, chargeKg: 60, done: true }]);
  });
});
