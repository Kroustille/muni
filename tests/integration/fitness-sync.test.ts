import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createPostgresFitnessSessionTemplateRepository } from "@/adapters/postgres/fitness-session-template-repository";
import { createPostgresFitnessScheduledSessionRepository } from "@/adapters/postgres/fitness-scheduled-session-repository";
import { createPostgresFitnessWorkoutRepository } from "@/adapters/postgres/fitness-workout-repository";
import { createPostgresFitnessSkipRepository } from "@/adapters/postgres/fitness-skip-repository";
import { createPostgresFitnessSettingsRepository } from "@/adapters/postgres/fitness-settings-repository";
import { createPostgresUserRepository } from "@/adapters/postgres/user-repository";
import { createFitnessSyncService } from "@/application/server/fitness-sync-service";
import { SyncValidationError } from "@/application/server/sync-service";
import { fitnessSessionTemplateToWire } from "@/domain/fitness/session-template";
import {
  defaultFitnessUserSettings,
  fitnessUserSettingsToWire,
  fitnessWorkoutLogToWire,
} from "@/domain/fitness/workout-log";
import * as m0027 from "../../db/migrations/0027_fitness_progression_settings";
import { createTestDatabase, type TestDatabase } from "../helpers/postgres-test-db";
import {
  doneSet,
  loggedFromRow,
  rangeTemplateRow,
  template,
  timedTemplateRow,
  warmupSet,
  workoutLog,
} from "../unit/fitness/fixtures";

const NOW = new Date("2026-01-01T12:00:00.000Z");

let testDb: TestDatabase | undefined;
let userId: string;

beforeAll(async () => {
  testDb = await createTestDatabase();
  const users = createPostgresUserRepository(testDb.db);
  userId = (
    await users.create({
      id: "10000000-0000-4000-8000-000000000099",
      email: "fitness-sync@test.local",
      googleSub: null,
      createdAt: NOW,
    })
  ).id;
});

afterAll(async () => {
  await testDb?.destroy();
});

describe("fitness sync", () => {
  it("pushes and pulls session template", async () => {
    if (testDb === undefined) return;
    const sync = createFitnessSyncService({
      templates: createPostgresFitnessSessionTemplateRepository(testDb.db),
      scheduled: createPostgresFitnessScheduledSessionRepository(testDb.db),
      workouts: createPostgresFitnessWorkoutRepository(testDb.db),
      skips: createPostgresFitnessSkipRepository(testDb.db),
      settings: createPostgresFitnessSettingsRepository(testDb.db),
      now: () => NOW,
    });

    const wire = fitnessSessionTemplateToWire({
      id: "11111111-2222-4333-8444-555555555555",
      title: "Force",
      sortOrder: 0,
      templateExercises: [],
      deletedAt: null,
      fieldsUpdatedAt: { title: "2026-01-01T12:00:00.000Z-0-dev" },
    });

    await sync.push(userId, {
      sessionTemplates: [wire],
      scheduledSessions: [],
      workoutLogs: [],
      skipRecords: [],
      settings: [],
    });
    const pulled = await sync.pull(userId, null, 100);
    expect(pulled.sessionTemplates.some((p) => p.id === wire.id)).toBe(true);
  });
});

describe("019 fields through the fitness sync (T1919)", () => {
  const service = () =>
    createFitnessSyncService({
      templates: createPostgresFitnessSessionTemplateRepository(testDb!.db),
      scheduled: createPostgresFitnessScheduledSessionRepository(testDb!.db),
      workouts: createPostgresFitnessWorkoutRepository(testDb!.db),
      skips: createPostgresFitnessSkipRepository(testDb!.db),
      settings: createPostgresFitnessSettingsRepository(testDb!.db),
    });
  const empty = {
    sessionTemplates: [],
    scheduledSessions: [],
    workoutLogs: [],
    skipRecords: [],
    settings: [],
  };

  it("round-trips a template with every target and a log with done, warm-up and a snapshot", async () => {
    if (testDb === undefined) return;
    const sync = service();
    const row = rangeTemplateRow({
      loadStepKg: 2.5,
      progression: "auto",
      notes: "Banc cran 2",
      dismissedSuggestionKey: null,
    });
    const tpl = template({ templateExercises: [row, timedTemplateRow({ restSeconds: 60 })] });
    const log = workoutLog({
      sessionTemplateId: tpl.id,
      loggedExercises: [
        loggedFromRow(row, [warmupSet(), doneSet(), doneSet({ reps: 11, rpe: 9 })], {
          note: "Mains larges",
        }),
      ],
    });
    await sync.push(userId, {
      ...empty,
      sessionTemplates: [fitnessSessionTemplateToWire(tpl)],
      workoutLogs: [fitnessWorkoutLogToWire(log)],
    });
    const pulled = await sync.pull(userId, null, 100);
    const pulledTemplate = pulled.sessionTemplates.find((p) => p.id === tpl.id);
    const pulledLog = pulled.workoutLogs.find((p) => p.id === log.id);
    expect(pulledTemplate?.template_exercises).toEqual(tpl.templateExercises);
    expect(pulledLog?.logged_exercises).toEqual(log.loggedExercises);
  });

  it("refuses invalid targets with a row error (422) and stores no row of the batch", async () => {
    if (testDb === undefined) return;
    const sync = service();
    for (const bad of [
      { targetReps: 8, targetRepsMax: 8 },
      { targetLoadKg: -1 },
      { restSeconds: 1000 },
    ]) {
      const good = template();
      const wrong = template({ templateExercises: [{ ...rangeTemplateRow(), ...bad }] });
      await expect(
        sync.push(userId, {
          ...empty,
          sessionTemplates: [
            fitnessSessionTemplateToWire(good),
            fitnessSessionTemplateToWire(wrong),
          ],
        }),
      ).rejects.toBeInstanceOf(SyncValidationError);
      const stored = await testDb.db
        .selectFrom("fitness_session_template")
        .select("id")
        .where("id", "in", [good.id, wrong.id])
        .execute();
      expect(stored).toEqual([]);
    }
  });

  it("stamps progression_suggestions_enabled: off then on on device A reads on everywhere", async () => {
    if (testDb === undefined) return;
    const sync = service();
    const base = { ...defaultFitnessUserSettings(), id: "ffffffff-ffff-4fff-8fff-ffffffff0019" };
    await sync.push(userId, {
      ...empty,
      settings: [
        fitnessUserSettingsToWire({
          ...base,
          progressionSuggestionsEnabled: false,
          fieldsUpdatedAt: { progressionSuggestionsEnabled: "1000-0-device-a" },
        }),
      ],
    });
    await sync.push(userId, {
      ...empty,
      settings: [
        fitnessUserSettingsToWire({
          ...base,
          progressionSuggestionsEnabled: true,
          fieldsUpdatedAt: { progressionSuggestionsEnabled: "2000-0-device-a" },
        }),
      ],
    });
    // An older device pushes its row without the field, with a later stamp elsewhere.
    const older = fitnessUserSettingsToWire({
      ...base,
      chargeUnit: "kg",
      fieldsUpdatedAt: { chargeUnit: "3000-0-device-b" },
    });
    delete (older as Record<string, unknown>).progression_suggestions_enabled;
    await sync.push(userId, { ...empty, settings: [older] });

    const pulled = await sync.pull(userId, null, 100);
    const settings = pulled.settings.find((row) => row.id === base.id);
    expect(settings?.progression_suggestions_enabled).toBe(true);
    expect(settings?.fields_updated_at.progression_suggestions_enabled).toBe("2000-0-device-a");
  });

  it("gives a row first pushed without the field the column default (on)", async () => {
    if (testDb === undefined) return;
    const sync = service();
    const older = fitnessUserSettingsToWire({
      ...defaultFitnessUserSettings(),
      id: "ffffffff-ffff-4fff-8fff-ffffffff0020",
    });
    delete (older as Record<string, unknown>).progression_suggestions_enabled;
    await sync.push(userId, { ...empty, settings: [older] });
    const row = await testDb.db
      .selectFrom("fitness_user_settings")
      .select("progression_suggestions_enabled")
      .where("id", "=", older.id)
      .executeTakeFirstOrThrow();
    expect(row.progression_suggestions_enabled).toBe(true);
  });
});

describe("migration 0027_fitness_progression_settings", () => {
  it(
    "goes down and up again on a table with rows, which read as on",
    { timeout: 30_000 },
    async () => {
      if (testDb === undefined) return;
      await testDb.db
        .insertInto("fitness_user_settings")
        .values({
          user_id: userId,
          id: "ffffffff-ffff-4fff-8fff-ffffffff0026",
          charge_unit: "kg",
          adherence_tracking_enabled: false,
          adherence_min_workouts_per_week: 1,
          deleted_at: null,
          fields_updated_at: JSON.stringify({}),
          server_updated_at: NOW.toISOString(),
        })
        .execute();
      await testDb.underSchemaLock(() => m0027.down(testDb!.db));
      const columns = async () =>
        (
          await testDb!.db
            .selectFrom("information_schema.columns")
            .select("column_name")
            .where("table_schema", "=", testDb!.schema)
            .where("table_name", "=", "fitness_user_settings")
            .execute()
        ).map((column) => column.column_name as string);
      expect(await columns()).not.toContain("progression_suggestions_enabled");

      await testDb.underSchemaLock(() => m0027.up(testDb!.db));
      const row = await testDb.db
        .selectFrom("fitness_user_settings")
        .select("progression_suggestions_enabled")
        .where("id", "=", "ffffffff-ffff-4fff-8fff-ffffffff0026")
        .executeTakeFirstOrThrow();
      expect(row.progression_suggestions_enabled).toBe(true);
    },
  );
});
