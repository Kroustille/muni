import { describe, expect, it } from "vitest";

import { formatWorkoutSummary } from "@/components/fitness/fitness-format";
import { workoutSummary } from "@/domain/fitness/workout-summary";
import { doneSet, emptySet, legacySet, loggedExercise, warmupSet, workoutLog } from "./fixtures";

/** T1932: « 5 exercices · 16 séries · 45 min » and the status label (FR-065). */

describe("workoutSummary", () => {
  it("counts the exercises done, the work sets and the minutes", () => {
    const log = workoutLog({
      startedAt: "2026-12-08T18:00:00.000Z",
      completedAt: "2026-12-08T18:45:20.000Z",
      loggedExercises: [
        loggedExercise({ sets: [warmupSet(), doneSet(), doneSet(), legacySet()] }),
        loggedExercise({ sets: [doneSet()] }),
        loggedExercise({ sets: [emptySet()] }),
      ],
    });
    expect(workoutSummary(log)).toEqual({
      exerciseCount: 2,
      workSetCount: 4,
      durationMinutes: 45,
      status: null,
    });
  });

  it("counts every exercise while none has a set yet, and has no duration in progress", () => {
    const log = workoutLog({
      status: "in_progress",
      completedAt: null,
      loggedExercises: [loggedExercise({ sets: [emptySet()] }), loggedExercise({ sets: [] })],
    });
    expect(workoutSummary(log)).toEqual({
      exerciseCount: 2,
      workSetCount: 0,
      durationMinutes: null,
      status: "inProgress",
    });
  });

  it("labels an abandoned log and ignores a clock that ran backwards", () => {
    const log = workoutLog({
      status: "abandoned",
      startedAt: "2026-12-08T18:00:00.000Z",
      completedAt: "2026-12-08T17:00:00.000Z",
    });
    expect(workoutSummary(log)).toMatchObject({ durationMinutes: null, status: "abandoned" });
  });
});

describe("formatWorkoutSummary", () => {
  it("joins the parts with plurals from the catalog", () => {
    expect(
      formatWorkoutSummary({
        exerciseCount: 5,
        workSetCount: 16,
        durationMinutes: 45,
        status: null,
      }),
    ).toBe("5 exercices · 16 séries · 45 min");
    expect(
      formatWorkoutSummary({
        exerciseCount: 1,
        workSetCount: 1,
        durationMinutes: null,
        status: null,
      }),
    ).toBe("1 exercice · 1 série");
    expect(
      formatWorkoutSummary({ exerciseCount: 0, workSetCount: 0, durationMinutes: 0, status: null }),
    ).toBe("0 exercice · 0 série · 0 min");
  });
});
