import { describe, expect, it } from "vitest";

import { buildWeekAdherenceView, isoWeekdayFromCalendarDate } from "@/domain/fitness/adherence";
import {
  derivePersonalRecords,
  isPersonalRecordOnSave,
  personalRecordExerciseIds,
} from "@/domain/fitness/progression";
import type { FitnessScheduledSession } from "@/domain/fitness/scheduled-session";
import type { FitnessSessionTemplate } from "@/domain/fitness/session-template";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import { doneSet, loggedExercise, warmupSet, workoutLog } from "./fixtures";

const baseLog = (overrides: Partial<FitnessWorkoutLog>): FitnessWorkoutLog => ({
  id: overrides.id ?? "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  status: "completed",
  calendarDate: "2026-10-13",
  sessionTemplateId: null,
  scheduledSessionId: null,
  title: "Test",
  startedAt: "2026-10-13T10:00:00.000Z",
  completedAt: "2026-10-13T11:00:00.000Z",
  catalogVersion: 1,
  loggedExercises: [],
  recovery: null,
  deletedAt: null,
  fieldsUpdatedAt: {},
  ...overrides,
});

describe("fitness progression and adherence", () => {
  it("derives max charge PR", () => {
    const logs = [
      baseLog({
        loggedExercises: [
          {
            exerciseId: "squat",
            nameFrSnapshot: "Squat",
            sets: [{ chargeKg: 80, reps: 5 }],
          },
        ],
      }),
      baseLog({
        id: "bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee",
        calendarDate: "2026-10-15",
        loggedExercises: [
          {
            exerciseId: "squat",
            nameFrSnapshot: "Squat",
            sets: [{ chargeKg: 90, reps: 3 }],
          },
        ],
      }),
    ];
    const prs = derivePersonalRecords(logs);
    expect(prs.get("squat")?.maxChargeKg).toBe(90);
  });

  it("detects PR on save", () => {
    const prior = [
      baseLog({
        loggedExercises: [
          { exerciseId: "squat", nameFrSnapshot: "Squat", sets: [{ chargeKg: 80 }] },
        ],
      }),
    ];
    expect(isPersonalRecordOnSave(prior, "squat", [{ chargeKg: 85 }])).toBe(true);
    expect(isPersonalRecordOnSave(prior, "squat", [{ chargeKg: 75 }])).toBe(false);
  });

  it("does not call the very first logged charge a PR (nothing to beat yet)", () => {
    expect(isPersonalRecordOnSave([], "squat", [{ chargeKg: 16, reps: 10 }])).toBe(false);
    const repsOnly = [
      baseLog({
        loggedExercises: [{ exerciseId: "squat", nameFrSnapshot: "Squat", sets: [{ reps: 12 }] }],
      }),
    ];
    expect(isPersonalRecordOnSave(repsOnly, "squat", [{ chargeKg: 20 }])).toBe(false);
  });

  it("flags only exercises of a workout that beat an earlier completed charge", () => {
    const earlier = baseLog({
      id: "11111111-bbbb-4ccc-8ddd-eeeeeeeeeeee",
      calendarDate: "2026-10-06",
      startedAt: "2026-10-06T10:00:00.000Z",
      loggedExercises: [
        {
          exerciseId: "bench",
          nameFrSnapshot: "Développé couché",
          sets: [{ chargeKg: 14, reps: 10 }],
        },
        { exerciseId: "row", nameFrSnapshot: "Rowing", sets: [{ chargeKg: 30 }] },
      ],
    });
    const later = baseLog({
      id: "33333333-bbbb-4ccc-8ddd-eeeeeeeeeeee",
      calendarDate: "2026-10-20",
      startedAt: "2026-10-20T10:00:00.000Z",
      loggedExercises: [
        { exerciseId: "bench", nameFrSnapshot: "Développé couché", sets: [{ chargeKg: 40 }] },
      ],
    });
    const workout = baseLog({
      id: "22222222-bbbb-4ccc-8ddd-eeeeeeeeeeee",
      status: "completed",
      calendarDate: "2026-10-13",
      startedAt: "2026-10-13T10:00:00.000Z",
      loggedExercises: [
        {
          exerciseId: "bench",
          nameFrSnapshot: "Développé couché",
          sets: [{ chargeKg: 16, reps: 10 }],
        },
        { exerciseId: "row", nameFrSnapshot: "Rowing", sets: [{ chargeKg: 25 }] },
        { exerciseId: "pullup", nameFrSnapshot: "Tractions", sets: [{ chargeKg: 5 }] },
        { exerciseId: "raise", nameFrSnapshot: "Élévations", sets: [] },
      ],
    });

    const ids = personalRecordExerciseIds(workout, [earlier, workout, later]);

    expect([...ids]).toEqual(["bench"]);
    expect([...personalRecordExerciseIds(workout, [workout])]).toEqual([]);
  });

  it("builds week adherence counts", () => {
    const templateId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    const scheduledId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const templates: FitnessSessionTemplate[] = [
      {
        id: templateId,
        title: "Lundi",
        sortOrder: 0,
        templateExercises: [],
        deletedAt: null,
        fieldsUpdatedAt: {},
      },
    ];
    const monday = "2026-10-12";
    const scheduled: FitnessScheduledSession[] = [
      {
        id: scheduledId,
        calendarDate: monday,
        sessionTemplateId: templateId,
        sortOrder: 0,
        titleSnapshot: null,
        templateExercisesSnapshot: null,
        deletedAt: null,
        fieldsUpdatedAt: {},
      },
    ];
    expect(isoWeekdayFromCalendarDate(monday)).toBe(1);
    const view = buildWeekAdherenceView(scheduled, templates, [], [], monday);
    expect(view.plannedCount).toBe(1);
    expect(view.completedCount).toBe(0);
  });

  it("counts workouts completed this week even when they were not scheduled", () => {
    const wednesday = "2026-10-14";
    const logs = [
      // Started from the session picker (template, no schedule).
      baseLog({
        id: "11111111-bbbb-4ccc-8ddd-eeeeeeeeeeee",
        calendarDate: "2026-10-13",
        sessionTemplateId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
      }),
      // Séance libre.
      baseLog({ id: "22222222-bbbb-4ccc-8ddd-eeeeeeeeeeee", calendarDate: wednesday }),
      baseLog({
        id: "33333333-bbbb-4ccc-8ddd-eeeeeeeeeeee",
        calendarDate: wednesday,
        status: "abandoned",
      }),
      baseLog({ id: "44444444-bbbb-4ccc-8ddd-eeeeeeeeeeee", calendarDate: "2026-10-11" }),
    ];

    const view = buildWeekAdherenceView([], [], logs, [], wednesday);

    expect(view.completedCount).toBe(2);
    expect(view.plannedCount).toBe(0);
  });
});

describe("records count work sets only (019 FR-027)", () => {
  const earlier = workoutLog({
    calendarDate: "2026-12-01",
    loggedExercises: [loggedExercise({ sets: [doneSet({ chargeKg: 60 })] })],
  });

  it("ignores a heavier warm-up and a set never validated", () => {
    const log = workoutLog({
      calendarDate: "2026-12-03",
      loggedExercises: [
        loggedExercise({
          sets: [warmupSet({ chargeKg: 100 }), { chargeKg: 90, reps: 5, done: false }, doneSet()],
        }),
      ],
    });
    expect(personalRecordExerciseIds(log, [earlier, log]).size).toBe(0);
    expect(derivePersonalRecords([earlier, log]).get("developpe-couche-barre")?.maxChargeKg).toBe(
      60,
    );
  });

  it("still flags a heavier work set", () => {
    const log = workoutLog({
      calendarDate: "2026-12-03",
      loggedExercises: [loggedExercise({ sets: [warmupSet(), doneSet({ chargeKg: 62.5 })] })],
    });
    expect([...personalRecordExerciseIds(log, [earlier, log])]).toEqual(["developpe-couche-barre"]);
  });
});
