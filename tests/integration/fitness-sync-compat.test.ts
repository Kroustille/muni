import "fake-indexeddb/auto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { openMuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbFitnessScheduledSessionRepository } from "@/adapters/indexeddb/fitness-scheduled-session-repository";
import { createIndexedDbFitnessSessionTemplateRepository } from "@/adapters/indexeddb/fitness-session-template-repository";
import { createIndexedDbFitnessSettingsRepository } from "@/adapters/indexeddb/fitness-settings-repository";
import { createIndexedDbFitnessSkipRepository } from "@/adapters/indexeddb/fitness-skip-repository";
import { createIndexedDbFitnessWorkoutRepository } from "@/adapters/indexeddb/fitness-workout-repository";
import { createFitnessSyncApply } from "@/application/fitness/sync-apply";
import { validatePushFitness } from "@/application/server/fitness-sync-service";
import { fitnessSessionTemplateToWire } from "@/domain/fitness/session-template";
import {
  defaultFitnessUserSettings,
  fitnessUserSettingsToWire,
  fitnessWorkoutLogToWire,
  type LoggedExercise,
} from "@/domain/fitness/workout-log";
import { startFitnessSyncServer, type FitnessSyncServer } from "../helpers/fitness-sync-devices";
import { STAMP, doneSet, rangeTemplateRow, template, workoutLog } from "../unit/fitness/fixtures";

/**
 * 019 release step 1 (FR-081, research R13, contract fitness-sync-api § Tests 2 and 3): keys a
 * later version writes survive this version's reads and rewrites, through the real routes, the
 * server merge and PostgreSQL; 008-shaped rows are still accepted.
 */

const LATER = { futureKey: { kept: true }, futureCount: 3 };

let server: FitnessSyncServer;

beforeAll(async () => {
  server = await startFitnessSyncServer("compat@fitness.test");
});

afterAll(async () => {
  await server?.stop();
});

beforeEach(async () => {
  await server.clear();
});

async function storedLoggedExercises(id: string): Promise<Record<string, unknown>[]> {
  const row = await server.testDb.db
    .selectFrom("fitness_workout_log")
    .select("logged_exercises")
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  return row.logged_exercises as Record<string, unknown>[];
}

async function storedTemplateExercises(id: string): Promise<Record<string, unknown>[]> {
  const row = await server.testDb.db
    .selectFrom("fitness_session_template")
    .select("template_exercises")
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  return row.template_exercises as Record<string, unknown>[];
}

describe("an unknown nested key is preserved across push, pull and rewrite (T1912)", () => {
  it("keeps a later set and exercise key when another device edits the workout", async () => {
    const later = await server.device("later-client");
    const current = await server.device("this-version");

    // A later client wrote a workout whose exercise and set carry keys this version ignores.
    const log = workoutLog({
      loggedExercises: [
        {
          exerciseId: "developpe-couche-barre",
          nameFrSnapshot: "Développé couché à la barre",
          ...LATER,
          sets: [{ ...doneSet(), ...LATER }, doneSet({ reps: 11 })],
        },
      ],
    });
    await createIndexedDbFitnessWorkoutRepository(later.db).upsert(log);
    await later.sync();
    expect((await storedLoggedExercises(log.id))[0]).toMatchObject(LATER);

    await current.sync();
    const pulled = await current.fitness.workoutUseCases.getWorkout(log.id);
    expect(pulled?.loggedExercises[0]).toMatchObject(LATER);

    // This version rewrites the workout: a set edited as the editor does it, and a new set.
    const edited: LoggedExercise[] = pulled!.loggedExercises.map((exercise) => ({
      ...exercise,
      sets: [
        ...exercise.sets.map((set, index) => (index === 0 ? { ...set, reps: 13 } : set)),
        { reps: 9 },
      ],
    }));
    await current.fitness.workoutUseCases.updateLoggedExercises(log.id, edited);
    await current.sync();

    const stored = await storedLoggedExercises(log.id);
    expect(stored[0]).toMatchObject(LATER);
    expect(stored[0]!.sets).toEqual([
      { ...doneSet(), ...LATER, reps: 13 },
      doneSet({ reps: 11 }),
      { reps: 9 },
    ]);

    // And back on the later client, nothing was stripped.
    await later.sync();
    const back = await later.fitness.workoutUseCases.getWorkout(log.id);
    expect(back?.loggedExercises[0]?.sets[0]).toMatchObject({ ...LATER, reps: 13 });
  });

  it("keeps later template row keys when another device renames the séance and adds a row", async () => {
    const later = await server.device("later-client");
    const current = await server.device("this-version");

    const row = { ...rangeTemplateRow(), ...LATER };
    const tpl = template({ templateExercises: [row] });
    await createIndexedDbFitnessSessionTemplateRepository(later.db).upsert(tpl);
    await later.sync();

    await current.sync();
    const pulled = await current.fitness.sessionTemplateUseCases.getTemplate(tpl.id);
    expect(pulled?.templateExercises[0]).toMatchObject(LATER);
    await current.fitness.sessionTemplateUseCases.updateTemplate(tpl.id, {
      title: "Haut du corps (lourd)",
      templateExercises: [...pulled!.templateExercises, { exerciseId: "squat-barre" }],
    });
    await current.sync();

    const stored = await storedTemplateExercises(tpl.id);
    expect(stored).toEqual([row, { exerciseId: "squat-barre" }]);

    await later.sync();
    const back = await later.fitness.sessionTemplateUseCases.getTemplate(tpl.id);
    expect(back?.title).toBe("Haut du corps (lourd)");
    expect(back?.templateExercises[0]).toEqual(row);
  });
});

describe("008-shaped rows are accepted (T1912)", () => {
  it("stores and syncs rows with no 019 key, an abandoned workout and 008 settings", async () => {
    const a = await server.device("device-a");
    const b = await server.device("device-b");

    const tpl = await a.fitness.sessionTemplateUseCases.createTemplate({
      title: "Jambes",
      templateExercises: [{ exerciseId: "squat-barre", defaultSetCount: 3, targetReps: 8 }],
    });
    const abandoned = await a.fitness.workoutUseCases.startWorkoutFromTemplate(tpl);
    await a.fitness.workoutUseCases.abandonWorkout(abandoned.id);
    await a.fitness.upsertUserSettings({ ...defaultFitnessUserSettings(), chargeUnit: "kg" });
    await a.sync();

    await b.sync();
    expect(await b.fitness.sessionTemplateUseCases.getTemplate(tpl.id)).toMatchObject({
      title: "Jambes",
      templateExercises: [{ exerciseId: "squat-barre", defaultSetCount: 3, targetReps: 8 }],
    });
    expect(await b.fitness.workoutUseCases.getWorkout(abandoned.id)).toMatchObject({
      status: "abandoned",
    });
    expect(await b.fitness.getUserSettings()).toMatchObject({ chargeUnit: "kg" });

    const rows = await server.testDb.db
      .selectFrom("fitness_workout_log")
      .select(["id", "status"])
      .execute();
    expect(rows).toEqual([{ id: abandoned.id, status: "abandoned" }]);
  });
});

describe("a row pulled from a later server (T1911 client reader)", () => {
  it("is applied with its unknown top-level keys and stamps dropped, and pushes back clean", async () => {
    const db = await openMuniDb(`fitness-compat-${Date.now()}`);
    const workouts = createIndexedDbFitnessWorkoutRepository(db);
    const settingsRepo = createIndexedDbFitnessSettingsRepository(db);
    const apply = createFitnessSyncApply({
      templates: createIndexedDbFitnessSessionTemplateRepository(db),
      scheduled: createIndexedDbFitnessScheduledSessionRepository(db),
      workouts,
      skips: createIndexedDbFitnessSkipRepository(db),
      settings: settingsRepo,
    });

    const log = workoutLog();
    const later = <W extends { fields_updated_at: Record<string, string> }>(wire: W) => ({
      ...wire,
      future_column: 42,
      fields_updated_at: { ...wire.fields_updated_at, future_column: STAMP },
    });
    const settingsWire = later({
      ...fitnessUserSettingsToWire(defaultFitnessUserSettings(), "2026-12-10T10:00:00.000Z"),
      progression_suggestions_enabled: false,
      fields_updated_at: { progression_suggestions_enabled: STAMP, charge_unit: STAMP },
    });
    await apply.applyRemote({
      sessionTemplates: [later(fitnessSessionTemplateToWire(template(), null))],
      scheduledSessions: [],
      workoutLogs: [later(fitnessWorkoutLogToWire(log, "2026-12-10T10:00:00.000Z"))],
      skipRecords: [],
      settings: [settingsWire],
    });

    const stored = await workouts.get(log.id);
    expect(stored).toBeDefined();
    expect(stored).not.toHaveProperty("future_column");
    expect(stored?.fieldsUpdatedAt).not.toHaveProperty("future_column");
    const storedSettings = await settingsRepo.get();
    // 019 knows progression_suggestions_enabled now; the later server's own column stays out.
    expect(storedSettings?.fieldsUpdatedAt).toEqual({
      chargeUnit: STAMP,
      progressionSuggestionsEnabled: STAMP,
    });
    expect(storedSettings?.progressionSuggestionsEnabled).toBe(false);
    expect(storedSettings).not.toHaveProperty("future_column");

    // Edited here, the row goes back without the field it could not hold: the server accepts it.
    await workouts.upsert({ ...stored!, title: "Haut du corps (bis)" });
    const payload = await apply.collectPushPayload();
    expect(payload.workoutLogs).toHaveLength(1);
    expect(payload.workoutLogs[0]).not.toHaveProperty("future_column");
    expect(() => validatePushFitness(payload)).not.toThrow();
    db.close();
  });
});
