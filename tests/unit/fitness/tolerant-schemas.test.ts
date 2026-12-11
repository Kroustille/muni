import { describe, expect, it } from "vitest";

import { SyncValidationError } from "@/application/server/sync-service";
import { validatePushFitness } from "@/application/server/fitness-sync-service";
import { sanitizeLoggedExercises } from "@/domain/fitness/field-input";
import {
  fitnessScheduledSessionToWire,
  fitnessScheduledSessionWireSchema,
  wireToFitnessScheduledSession,
  type FitnessScheduledSession,
} from "@/domain/fitness/scheduled-session";
import {
  fitnessSessionTemplateSchema,
  fitnessSessionTemplateToWire,
  fitnessSessionTemplateWireSchema,
  wireToFitnessSessionTemplate,
} from "@/domain/fitness/session-template";
import {
  fitnessSkipRecordToWire,
  fitnessUserSettingsToWire,
  fitnessUserSettingsWireSchema,
  fitnessWorkoutLogSchema,
  fitnessWorkoutLogToWire,
  fitnessWorkoutLogWireSchema,
  validateLoggedExercises,
  wireToFitnessSkipRecord,
  wireToFitnessUserSettings,
  wireToFitnessWorkoutLog,
  type FitnessSkipRecord,
  type LoggedExercise,
} from "@/domain/fitness/workout-log";
import {
  STAMP,
  doneSet,
  loggedExercise,
  rangeTemplateRow,
  settings,
  template,
  uuid,
  warmupSet,
  workoutLog,
} from "./fixtures";

/**
 * 019 Phase 3 (FR-081, research R13): readers that keep what a later version writes. Nested
 * exercise and set objects keep unknown keys through every read and rewrite; top-level wires
 * drop unknown keys (and their stamps) on the pull path; the server still refuses an unknown
 * top-level key on push.
 */

const FUTURE = { futureKey: { nested: [1, 2] }, futureFlag: true };

function templateWire() {
  const row = { ...rangeTemplateRow(), ...FUTURE };
  return fitnessSessionTemplateToWire(
    template({ templateExercises: [row] }),
    "2026-12-10T10:00:00.000Z",
  );
}

function workoutWire() {
  const exercise = {
    ...loggedExercise({
      templateExerciseKey: uuid(),
      target: { sets: 3, reps: 8, repsMax: 12, loadKg: 60 },
      note: "Banc cran 2",
      sets: [warmupSet(), { ...doneSet(), ...FUTURE }, doneSet({ reps: 11 })],
    }),
    ...FUTURE,
  };
  return fitnessWorkoutLogToWire(
    workoutLog({ loggedExercises: [exercise] }),
    "2026-12-10T10:00:00.000Z",
  );
}

function scheduledRow(): FitnessScheduledSession {
  return {
    id: uuid(),
    calendarDate: "2026-12-12",
    sessionTemplateId: uuid(),
    sortOrder: 0,
    titleSnapshot: "Haut du corps",
    templateExercisesSnapshot: [{ ...rangeTemplateRow(), ...FUTURE }],
    deletedAt: null,
    fieldsUpdatedAt: { calendarDate: STAMP },
  };
}

function skipRow(): FitnessSkipRecord {
  return {
    id: uuid(),
    calendarDate: "2026-12-12",
    scheduledSessionId: uuid(),
    sessionTemplateId: null,
    titleSnapshot: "Haut du corps",
    note: null,
    deletedAt: null,
    fieldsUpdatedAt: { calendarDate: STAMP },
  };
}

describe("unknown nested keys survive wire → domain → wire (T1910)", () => {
  it("keeps them in template rows", () => {
    const wire = templateWire();
    const back = fitnessSessionTemplateToWire(
      wireToFitnessSessionTemplate(wire),
      wire.server_updated_at,
    );
    expect(back).toEqual(wire);
    expect(back.template_exercises[0]).toMatchObject(FUTURE);
  });

  it("keeps them in logged exercises and in sets", () => {
    const wire = workoutWire();
    const back = fitnessWorkoutLogToWire(wireToFitnessWorkoutLog(wire), wire.server_updated_at);
    expect(back).toEqual(wire);
    expect(back.logged_exercises[0]).toMatchObject(FUTURE);
    expect(back.logged_exercises[0]!.sets[1]).toMatchObject(FUTURE);
    expect(back.logged_exercises[0]).toMatchObject({
      templateExerciseKey: expect.any(String),
      target: { sets: 3, reps: 8, repsMax: 12, loadKg: 60 },
      note: "Banc cran 2",
    });
    expect(back.logged_exercises[0]!.sets[0]).toMatchObject({ done: true, warmup: true });
  });

  it("keeps them in the template snapshot of a planned séance", () => {
    const wire = fitnessScheduledSessionToWire(scheduledRow(), null);
    expect(fitnessScheduledSessionWireSchema.safeParse(wire).success).toBe(true);
    const back = fitnessScheduledSessionToWire(wireToFitnessScheduledSession(wire), null);
    expect(back.template_exercises_snapshot?.[0]).toMatchObject(FUTURE);
  });

  it("keeps them through the domain schemas the use cases write with", () => {
    const log = wireToFitnessWorkoutLog(workoutWire());
    const parsed = fitnessWorkoutLogSchema.parse(log);
    expect(parsed.loggedExercises[0]).toMatchObject(FUTURE);
    expect(parsed.loggedExercises[0]!.sets[1]).toMatchObject(FUTURE);

    const tpl = wireToFitnessSessionTemplate(templateWire());
    expect(fitnessSessionTemplateSchema.parse(tpl).templateExercises[0]).toMatchObject(FUTURE);
  });

  it("keeps them when a workout is rewritten with an invalid value dropped (A1 sanitizer)", () => {
    const exercises = [
      {
        ...loggedExercise({ sets: [{ ...doneSet({ rpe: 11 }), ...FUTURE }] }),
        ...FUTURE,
      },
    ] as unknown as LoggedExercise[];
    expect(validateLoggedExercises(exercises)).not.toBeNull();

    const clean = sanitizeLoggedExercises(exercises);
    expect(validateLoggedExercises(clean)).toBeNull();
    expect(clean[0]).toMatchObject(FUTURE);
    expect(clean[0]!.sets[0]).toMatchObject({ ...FUTURE, reps: 12, chargeKg: 60, done: true });
    expect(clean[0]!.sets[0]).not.toHaveProperty("rpe");
  });
});

describe("unknown top-level keys are stripped on the pull parse (T1910)", () => {
  const extra = { future_column: "later", fields_updated_at_extra: 1 };
  const withStamp = <W extends { fields_updated_at: Record<string, string> }>(wire: W) => ({
    ...wire,
    ...extra,
    fields_updated_at: { ...wire.fields_updated_at, future_column: STAMP },
  });

  it("reads a template, a workout, a planned séance, a skip and settings from a later server", () => {
    const tpl = wireToFitnessSessionTemplate(withStamp(templateWire()) as never);
    const log = wireToFitnessWorkoutLog(withStamp(workoutWire()) as never);
    const planned = wireToFitnessScheduledSession(
      withStamp(fitnessScheduledSessionToWire(scheduledRow(), null)) as never,
    );
    const skip = wireToFitnessSkipRecord(
      withStamp(fitnessSkipRecordToWire(skipRow(), null)) as never,
    );
    const userSettings = wireToFitnessUserSettings(
      withStamp(fitnessUserSettingsToWire(settings(), null)) as never,
    );

    for (const row of [tpl, log, planned, skip, userSettings]) {
      expect(row).not.toHaveProperty("future_column");
      expect(row).not.toHaveProperty("futureColumn");
      expect(row).not.toHaveProperty("fields_updated_at_extra");
      // A stamp for a field this version cannot hold is never claimed back on a later push.
      expect(row.fieldsUpdatedAt).not.toHaveProperty("future_column");
      expect(row.fieldsUpdatedAt).not.toHaveProperty("futureColumn");
    }
    // Known stamps stay.
    expect(tpl.fieldsUpdatedAt).toMatchObject({ title: STAMP, templateExercises: STAMP });
    expect(log.fieldsUpdatedAt).toMatchObject({ status: STAMP, loggedExercises: STAMP });
  });
});

describe("settings wire and progression_suggestions_enabled (T1910)", () => {
  it("parses with and without the new field", () => {
    const wire = fitnessUserSettingsToWire(settings(), null);
    expect(fitnessUserSettingsWireSchema.safeParse(wire).success).toBe(true);
    const withField = {
      ...wire,
      progression_suggestions_enabled: false,
      fields_updated_at: { progression_suggestions_enabled: STAMP },
    };
    expect(fitnessUserSettingsWireSchema.safeParse(withField).success).toBe(true);
    expect(wireToFitnessUserSettings(wire).chargeUnit).toBe("kg");
    expect(wireToFitnessUserSettings(withField).chargeUnit).toBe("kg");
  });

  it("is accepted on push, and still type-checked", () => {
    const wire = fitnessUserSettingsToWire(settings(), null);
    expect(
      validatePushFitness({ settings: [{ ...wire, progression_suggestions_enabled: true }] })
        .settings,
    ).toHaveLength(1);
    expect(() =>
      validatePushFitness({ settings: [{ ...wire, progression_suggestions_enabled: "yes" }] }),
    ).toThrow(SyncValidationError);
  });
});

describe("server push validation (T1910)", () => {
  it("still rejects an unknown top-level key", () => {
    expect(() =>
      validatePushFitness({ sessionTemplates: [{ ...templateWire(), future_column: 1 }] }),
    ).toThrow(SyncValidationError);
    expect(() =>
      validatePushFitness({ workoutLogs: [{ ...workoutWire(), future_column: 1 }] }),
    ).toThrow(SyncValidationError);
    expect(() =>
      validatePushFitness({
        settings: [{ ...fitnessUserSettingsToWire(settings(), null), future_column: 1 }],
      }),
    ).toThrow(SyncValidationError);
  });

  it("accepts unknown nested keys", () => {
    const validated = validatePushFitness({
      sessionTemplates: [templateWire()],
      workoutLogs: [workoutWire()],
      scheduledSessions: [fitnessScheduledSessionToWire(scheduledRow(), null)],
    });
    expect(validated.sessionTemplates[0]!.template_exercises[0]).toMatchObject(FUTURE);
    expect(validated.workoutLogs[0]!.logged_exercises[0]!.sets[1]).toMatchObject(FUTURE);
    expect(validated.scheduledSessions[0]!.template_exercises_snapshot?.[0]).toMatchObject(FUTURE);
  });
});

describe("known nested keys keep their type checks (T1910)", () => {
  const withSet = (set: Record<string, unknown>) => {
    const wire = workoutWire();
    return {
      ...wire,
      logged_exercises: [{ ...wire.logged_exercises[0]!, sets: [set] }],
    };
  };

  it.each([
    ["reps 8.5", { reps: 8.5 }],
    ["rpe 11", { rpe: 11 }],
    ["a negative weight", { chargeKg: -1 }],
    ["a text duration", { durationSeconds: "90" }],
  ])("refuses a set with %s", (_label, set) => {
    expect(fitnessWorkoutLogWireSchema.safeParse(withSet(set)).success).toBe(false);
  });

  it("refuses a logged exercise with no name snapshot", () => {
    const wire = workoutWire();
    const { nameFrSnapshot, ...rest } = wire.logged_exercises[0]!;
    void nameFrSnapshot;
    expect(
      fitnessWorkoutLogWireSchema.safeParse({ ...wire, logged_exercises: [rest] }).success,
    ).toBe(false);
  });

  it.each([
    ["an empty exercise id", { exerciseId: "" }],
    ["a negative set count", { exerciseId: "pompes", defaultSetCount: -1 }],
    ["decimal reps", { exerciseId: "pompes", targetReps: 8.5 }],
    ["a note too long", { exerciseId: "pompes", notes: "x".repeat(2001) }],
  ])("refuses a template row with %s", (_label, row) => {
    const wire = templateWire();
    expect(
      fitnessSessionTemplateWireSchema.safeParse({ ...wire, template_exercises: [row] }).success,
    ).toBe(false);
  });
});
