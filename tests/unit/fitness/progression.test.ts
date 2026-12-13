import { describe, expect, it } from "vitest";

import { buildWeekAdherenceView, isoWeekdayFromCalendarDate } from "@/domain/fitness/adherence";
import {
  derivePersonalRecords,
  exerciseOccurrences,
  exerciseRecords,
  exercisesByLastUse,
  isPersonalRecordOnSave,
  kindFromHistory,
  lowerIsBetter,
  metricsFor,
  metricValue,
  personalRecordExerciseIds,
  progressionSeries,
  recordsBeaten,
} from "@/domain/fitness/progression";
import type { FitnessScheduledSession } from "@/domain/fitness/scheduled-session";
import type { FitnessSessionTemplate } from "@/domain/fitness/session-template";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import { addDays, doneSet, loggedExercise, warmupSet, workoutLog } from "./fixtures";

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

/* ------------------------------------------------------------------------------------------ */
/* T1958: records v2, series per metric, target steps (019 FR-050, FR-051, SC-005).           */
/* ------------------------------------------------------------------------------------------ */

const EXTERNAL = { loadType: "external", measure: "reps" } as const;
const BODYWEIGHT = { loadType: "bodyweight", measure: "reps" } as const;
const TIMED = { loadType: "bodyweight", measure: "time" } as const;
const ASSISTED = { loadType: "assisted", measure: "reps" } as const;
const CARDIO = { loadType: "none", measure: "time" } as const;

const BENCH = "developpe-couche-barre";

/** A completed workout on `date` with these work sets of one exercise. */
function session(
  date: string,
  sets: Parameters<typeof doneSet>[0][],
  extra: Partial<Parameters<typeof loggedExercise>[0]> = {},
) {
  return workoutLog({
    calendarDate: date,
    loggedExercises: [loggedExercise({ sets: sets.map((set) => doneSet(set)), ...extra })],
  });
}

describe("metrics per load type (FR-050)", () => {
  it("offers estimated max, weight and volume for a loaded exercise", () => {
    expect(metricsFor(EXTERNAL)).toEqual(["e1rm", "heaviest", "volume"]);
  });

  it("offers best set and total for bodyweight, duration when timed, assistance when assisted", () => {
    expect(metricsFor(BODYWEIGHT)).toEqual(["bestReps", "totalReps"]);
    expect(metricsFor(TIMED)).toEqual(["duration"]);
    expect(metricsFor(CARDIO)).toEqual(["duration"]);
    expect(metricsFor(ASSISTED)).toEqual(["assistance"]);
  });

  it("knows lower assistance is better", () => {
    expect(lowerIsBetter("assistance")).toBe(true);
    expect(lowerIsBetter("e1rm")).toBe(false);
  });
});

describe("metricValue: the best work set of one séance", () => {
  const sets = [doneSet({ chargeKg: 60, reps: 12 }), doneSet({ chargeKg: 70, reps: 5 })];

  it("takes the estimated max on sets of 12 reps or fewer", () => {
    expect(metricValue(sets, "e1rm")).toBeCloseTo(84, 5);
    expect(metricValue([doneSet({ chargeKg: 100, reps: 1 })], "e1rm")).toBe(100);
    expect(metricValue([doneSet({ chargeKg: 50, reps: 13 })], "e1rm")).toBeNull();
  });

  it("takes the heaviest weight and the volume", () => {
    expect(metricValue(sets, "heaviest")).toBe(70);
    expect(metricValue(sets, "volume")).toBe(60 * 12 + 70 * 5);
  });

  it("takes the best set and the total reps", () => {
    const pushUps = [
      doneSet({ chargeKg: undefined, reps: 15 }),
      doneSet({ chargeKg: undefined, reps: 12 }),
    ];
    expect(metricValue(pushUps, "bestReps")).toBe(15);
    expect(metricValue(pushUps, "totalReps")).toBe(27);
  });

  it("takes the longest hold and the least assistance", () => {
    const holds = [
      doneSet({ reps: undefined, chargeKg: undefined, durationSeconds: 45 }),
      doneSet({ reps: undefined, chargeKg: undefined, durationSeconds: 50 }),
    ];
    expect(metricValue(holds, "duration")).toBe(50);
    const assisted = [doneSet({ chargeKg: 20, reps: 8 }), doneSet({ chargeKg: 15, reps: 6 })];
    expect(metricValue(assisted, "assistance")).toBe(15);
  });

  it("gives nothing when no set carries the metric", () => {
    expect(metricValue([], "heaviest")).toBeNull();
    expect(metricValue([doneSet({ chargeKg: undefined, reps: 10 })], "heaviest")).toBeNull();
  });
});

describe("progressionSeries (FR-050)", () => {
  it("draws one point per completed séance, oldest first, from work sets only", () => {
    const logs = [
      session("2026-11-10", [{ chargeKg: 62.5, reps: 8 }]),
      session("2026-11-03", [{ chargeKg: 60, reps: 10 }]),
      workoutLog({
        calendarDate: "2026-11-17",
        loggedExercises: [
          loggedExercise({
            sets: [warmupSet({ chargeKg: 100 }), doneSet({ chargeKg: 65, reps: 6 })],
          }),
        ],
      }),
    ];
    const { points } = progressionSeries(logs, BENCH, "heaviest");
    expect(points.map((point) => [point.calendarDate, point.value])).toEqual([
      ["2026-11-03", 60],
      ["2026-11-10", 62.5],
      ["2026-11-17", 65],
    ]);
  });

  it("leaves out deleted, in-progress and abandoned workouts, and séances with no value", () => {
    const logs = [
      session("2026-11-03", [{ chargeKg: 60, reps: 10 }]),
      { ...session("2026-11-04", [{ chargeKg: 90 }]), deletedAt: "2026-11-05T00:00:00.000Z" },
      { ...session("2026-11-06", [{ chargeKg: 95 }]), status: "in_progress" as const },
      { ...session("2026-11-07", [{ chargeKg: 99 }]), status: "abandoned" as const },
      session("2026-11-08", [{ chargeKg: 50, reps: 15 }]),
    ];
    const e1rm = progressionSeries(logs, BENCH, "e1rm").points;
    expect(e1rm.map((point) => point.calendarDate)).toEqual(["2026-11-03"]);
  });

  it("counts both rows of an exercise done twice in one séance", () => {
    const log = workoutLog({
      loggedExercises: [
        loggedExercise({ sets: [doneSet({ chargeKg: 60, reps: 10 })] }),
        loggedExercise({ sets: [doneSet({ chargeKg: 50, reps: 10 })] }),
      ],
    });
    expect(progressionSeries([log], BENCH, "volume").points[0]?.value).toBe(1100);
  });

  it("steps the target line when the snapshot changes", () => {
    const at = (loadKg: number) => ({ target: { sets: 3, reps: 8, repsMax: 12, loadKg } });
    const logs = [
      session("2026-11-03", [{ chargeKg: 60, reps: 12 }], at(60)),
      session("2026-11-10", [{ chargeKg: 60, reps: 12 }], at(60)),
      session("2026-11-17", [{ chargeKg: 62.5, reps: 9 }], at(62.5)),
      session("2026-11-24", [{ chargeKg: 62.5, reps: 10 }]),
    ];
    expect(progressionSeries(logs, BENCH, "heaviest").targetSteps).toEqual([
      { fromDate: "2026-11-03", value: 60, target: at(60).target },
      { fromDate: "2026-11-17", value: 62.5, target: at(62.5).target },
    ]);
    const reps = progressionSeries(logs, BENCH, "e1rm").targetSteps;
    expect(reps.map((step) => step.fromDate)).toEqual(["2026-11-03", "2026-11-17"]);
    expect(reps[0]?.value).toBeCloseTo(60 * (1 + 12 / 30), 5);
  });

  it("labels each step with the séance's own target, not the metric it is drawn at", () => {
    // The owner read « Objectif 91 kg » on « Max estimé » for a 65 kg × 8–12 séance: each step
    // carries the target as the séance states it, so the label can say « 3 × 8–12 · 65 kg ».
    const logs = [
      session("2026-11-03", [{ chargeKg: 65, reps: 10 }], {
        target: { sets: 3, reps: 8, repsMax: 12, loadKg: 65 },
      }),
      // Same weight, a new range: the weight line stays flat, its label follows the newest target.
      session("2026-11-10", [{ chargeKg: 65, reps: 11 }], {
        target: { sets: 3, reps: 10, repsMax: 12, loadKg: 65 },
      }),
    ];
    const e1rm = progressionSeries(logs, BENCH, "e1rm").targetSteps;
    expect(e1rm).toHaveLength(1);
    expect(e1rm[0]?.value).toBeCloseTo(91, 5);
    expect(e1rm[0]?.target).toEqual({ sets: 3, reps: 10, repsMax: 12, loadKg: 65 });
    expect(progressionSeries(logs, BENCH, "heaviest").targetSteps).toEqual([
      { fromDate: "2026-11-03", value: 65, target: { sets: 3, reps: 10, repsMax: 12, loadKg: 65 } },
    ]);
  });

  it("has no target line without snapshots", () => {
    const logs = [session("2026-11-03", [{ chargeKg: 60, reps: 12 }])];
    expect(progressionSeries(logs, BENCH, "heaviest").targetSteps).toEqual([]);
  });
});

describe("exerciseRecords (FR-051)", () => {
  it("lists weight, estimated max and reps at a weight for a loaded exercise, with dates", () => {
    const logs = [
      session("2026-11-03", [{ chargeKg: 60, reps: 12 }]),
      session("2026-11-10", [{ chargeKg: 70, reps: 5 }]),
      session("2026-11-17", [{ chargeKg: 65, reps: 8 }]),
    ];
    const records = exerciseRecords(logs, BENCH, EXTERNAL);
    expect(records.map((record) => record.kind)).toEqual(["heaviest", "e1rm", "repsAtLoad"]);
    expect(records[0]).toMatchObject({ value: 70, reps: 5, calendarDate: "2026-11-10" });
    expect(records[1]?.value).toBeCloseTo(84, 5);
    expect(records[1]?.calendarDate).toBe("2026-11-03");
    expect(records[2]).toMatchObject({ value: 12, chargeKg: 60, calendarDate: "2026-11-03" });
  });

  it("keeps the earliest date on a tie", () => {
    const logs = [
      session("2026-11-10", [{ chargeKg: 70, reps: 5 }]),
      session("2026-11-03", [{ chargeKg: 70, reps: 5 }]),
    ];
    expect(exerciseRecords(logs, BENCH, EXTERNAL)[0]?.calendarDate).toBe("2026-11-03");
  });

  it("prefers the heavier weight for the same reps", () => {
    const logs = [
      session("2026-11-03", [{ chargeKg: 50, reps: 12 }]),
      session("2026-11-10", [{ chargeKg: 60, reps: 12 }]),
    ];
    expect(exerciseRecords(logs, BENCH, EXTERNAL)[2]).toMatchObject({ value: 12, chargeKg: 60 });
  });

  it("has most reps for bodyweight, the longest hold when timed, least assistance when assisted", () => {
    const reps = [session("2026-11-03", [{ chargeKg: undefined, reps: 18 }])];
    expect(exerciseRecords(reps, BENCH, BODYWEIGHT)).toEqual([
      expect.objectContaining({ kind: "mostReps", value: 18 }),
    ]);
    const holds = [
      session("2026-11-03", [{ chargeKg: undefined, reps: undefined, durationSeconds: 60 }]),
    ];
    expect(exerciseRecords(holds, BENCH, TIMED)).toEqual([
      expect.objectContaining({ kind: "longestHold", value: 60 }),
    ]);
    const assisted = [
      session("2026-11-03", [{ chargeKg: 20, reps: 8 }]),
      session("2026-11-10", [{ chargeKg: 15, reps: 6 }]),
      session("2026-11-17", [{ chargeKg: 15, reps: 8 }]),
    ];
    expect(exerciseRecords(assisted, BENCH, ASSISTED)).toEqual([
      expect.objectContaining({ kind: "leastAssistance", value: 15, calendarDate: "2026-11-10" }),
    ]);
  });

  it("leaves out warm-ups, deleted and in-progress workouts", () => {
    const logs = [
      session("2026-11-03", [{ chargeKg: 60, reps: 10 }]),
      workoutLog({
        calendarDate: "2026-11-10",
        loggedExercises: [loggedExercise({ sets: [warmupSet({ chargeKg: 100, reps: 3 })] })],
      }),
      { ...session("2026-11-11", [{ chargeKg: 90 }]), deletedAt: "2026-11-12T00:00:00.000Z" },
      { ...session("2026-11-12", [{ chargeKg: 95 }]), status: "in_progress" as const },
    ];
    expect(exerciseRecords(logs, BENCH, EXTERNAL)[0]?.value).toBe(60);
  });

  it("has no record for an exercise never logged", () => {
    expect(exerciseRecords([], BENCH, EXTERNAL)).toEqual([]);
  });
});

describe("recordsBeaten: the « Record personnel » badge on records v2", () => {
  const earlier = session("2026-11-03", [{ chargeKg: 60, reps: 10 }]);

  it("flags more reps at the same weight through the estimated max", () => {
    const log = session("2026-11-10", [{ chargeKg: 60, reps: 12 }]);
    const beaten = recordsBeaten(log, [earlier, log], () => EXTERNAL);
    expect(beaten.get(BENCH)?.map((record) => record.kind)).toEqual(["e1rm"]);
    expect([...personalRecordExerciseIds(log, [earlier, log], () => EXTERNAL)]).toEqual([BENCH]);
  });

  it("flags less assistance for an assisted exercise", () => {
    const before = session("2026-11-03", [{ chargeKg: 20, reps: 8 }]);
    const log = session("2026-11-10", [{ chargeKg: 15, reps: 8 }]);
    expect(recordsBeaten(log, [before, log], () => ASSISTED).get(BENCH)?.[0]).toMatchObject({
      kind: "leastAssistance",
      value: 15,
    });
  });

  it("never flags the first time, and counts an in-progress workout against the past", () => {
    const first = session("2026-11-03", [{ chargeKg: 60, reps: 10 }]);
    expect(recordsBeaten(first, [first], () => EXTERNAL).size).toBe(0);
    const live = {
      ...session("2026-11-10", [{ chargeKg: 65, reps: 5 }]),
      status: "in_progress" as const,
    };
    expect([...recordsBeaten(live, [earlier, live], () => EXTERNAL).keys()]).toEqual([BENCH]);
  });
});

describe("Exercices: by last use (FR-052)", () => {
  it("lists every logged exercise once, newest first, with its last work sets", () => {
    const logs = [
      session("2026-11-03", [{ chargeKg: 60, reps: 10 }]),
      workoutLog({
        calendarDate: "2026-11-10",
        loggedExercises: [
          loggedExercise({
            exerciseId: "pompes",
            nameFrSnapshot: "Pompes",
            sets: [doneSet({ chargeKg: undefined, reps: 15 })],
          }),
          loggedExercise({
            exerciseId: "squat-barre",
            nameFrSnapshot: "Squat",
            sets: [warmupSet()],
          }),
        ],
      }),
      session("2026-11-08", [{ chargeKg: 62.5, reps: 8 }]),
    ];
    const uses = exercisesByLastUse(logs);
    expect(uses.map((use) => [use.exerciseId, use.lastDate])).toEqual([
      ["pompes", "2026-11-10"],
      [BENCH, "2026-11-08"],
    ]);
    expect(uses[1]?.lastSets).toEqual([doneSet({ chargeKg: 62.5, reps: 8 })]);
  });

  it("lists the séances of one exercise, newest first, with their work sets", () => {
    const logs = [
      session("2026-11-03", [
        { chargeKg: 60, reps: 12 },
        { chargeKg: 60, reps: 11 },
      ]),
      session("2026-11-10", [{ chargeKg: 62.5, reps: 8 }]),
    ];
    const occurrences = exerciseOccurrences(logs, BENCH);
    expect(occurrences.map((occurrence) => occurrence.calendarDate)).toEqual([
      "2026-11-10",
      "2026-11-03",
    ]);
    expect(occurrences[1]?.sets.map((set) => set.reps)).toEqual([12, 11]);
    expect(occurrences[0]?.workoutId).toBe(logs[1]?.id);
  });
});

describe("SC-005: 1 000 workouts", () => {
  it("computes the series and the records in under 100 ms", () => {
    const logs = Array.from({ length: 1000 }, (_, index) =>
      workoutLog({
        calendarDate: addDays("2024-01-01", index),
        loggedExercises: [
          loggedExercise({
            sets: [
              doneSet({ chargeKg: 40 + (index % 40), reps: 8 }),
              doneSet({ chargeKg: 40 + (index % 40), reps: 7 }),
              doneSet({ chargeKg: 40 + (index % 40), reps: 6 }),
            ],
            target: { sets: 3, reps: 8, loadKg: 40 + Math.floor(index / 50) },
          }),
          loggedExercise({ exerciseId: "pompes", sets: [doneSet({ chargeKg: undefined })] }),
        ],
      }),
    );
    const started = performance.now();
    for (const metric of metricsFor(EXTERNAL)) progressionSeries(logs, BENCH, metric);
    exerciseRecords(logs, BENCH, EXTERNAL);
    exercisesByLastUse(logs);
    expect(performance.now() - started).toBeLessThan(100);
  });
});

describe("kindFromHistory: an exercise missing from the catalog", () => {
  it("reads the kind from its logged sets", () => {
    expect(kindFromHistory([session("2026-11-03", [{ chargeKg: 60, reps: 8 }])], BENCH)).toEqual(
      EXTERNAL,
    );
    expect(
      kindFromHistory([session("2026-11-03", [{ chargeKg: undefined, reps: 8 }])], BENCH),
    ).toEqual(BODYWEIGHT);
    expect(
      kindFromHistory(
        [session("2026-11-03", [{ chargeKg: undefined, reps: undefined, durationSeconds: 30 }])],
        BENCH,
      ),
    ).toEqual(TIMED);
  });
});
