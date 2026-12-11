import { describe, expect, it } from "vitest";

import { typeInSet, withPlaceholders } from "@/domain/fitness/workout-edits";
import { loggedExercise } from "./fixtures";

/** FR-023: typing reps, a weight or a duration marks the set done, with what it showed. */

describe("withPlaceholders", () => {
  it("fills only the empty fields", () => {
    expect(withPlaceholders({ reps: 10 }, { chargeKg: 60, reps: 12 })).toEqual({
      reps: 10,
      chargeKg: 60,
    });
    expect(withPlaceholders({ rpe: 8 }, { durationSeconds: 45 })).toEqual({
      rpe: 8,
      durationSeconds: 45,
    });
  });
});

describe("typeInSet", () => {
  const exercises = [loggedExercise({ sets: [{}, {}] })];
  const at = { exercise: 0, set: 1 };

  it("marks the set done with the placeholders it showed", () => {
    const next = typeInSet(exercises, at, { reps: 10 }, "reps", { chargeKg: 60, reps: 12 });
    expect(next[0]?.sets[1]).toEqual({ reps: 10, chargeKg: 60, done: true });
    expect(next[0]?.sets[0]).toEqual({});
  });

  it("keeps the done flag as it was for RPE or a note, and when the field is emptied", () => {
    const rpe = typeInSet(exercises, at, { rpe: 8 }, "rpe", { chargeKg: 60 });
    expect(rpe[0]?.sets[1]).toEqual({ rpe: 8 });
    const cleared = typeInSet(exercises, at, {}, "charge", { chargeKg: 60 });
    expect(cleared[0]?.sets[1]).toEqual({});
  });
});
