import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createPostgresFitnessScheduledSessionRepository } from "@/adapters/postgres/fitness-scheduled-session-repository";
import { createPostgresFitnessSessionTemplateRepository } from "@/adapters/postgres/fitness-session-template-repository";
import { createPostgresFitnessSettingsRepository } from "@/adapters/postgres/fitness-settings-repository";
import { createPostgresFitnessSkipRepository } from "@/adapters/postgres/fitness-skip-repository";
import { createPostgresFitnessWorkoutRepository } from "@/adapters/postgres/fitness-workout-repository";
import { createPostgresPlantsGardenCareProfileRepository } from "@/adapters/postgres/plants-garden-care-profile-repository";
import { createPostgresPlantsGardenPlantRepository } from "@/adapters/postgres/plants-garden-plant-repository";
import { createPostgresUserRepository } from "@/adapters/postgres/user-repository";
import { createFitnessSyncService } from "@/application/server/fitness-sync-service";
import type { FitnessScheduledSession } from "@/domain/fitness/scheduled-session";
import {
  fitnessSessionTemplateToWire,
  type FitnessSessionTemplate,
  type TemplateExercise,
} from "@/domain/fitness/session-template";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import type { Plant, PlantSeasonalHint } from "@/domain/plant";
import type { PlantCareProfile } from "@/domain/plant-care-profile";
import { createTestDatabase, type TestDatabase } from "../helpers/postgres-test-db";

/**
 * node-postgres binds a JS array as a PostgreSQL array literal (`{...}`), which a jsonb
 * column rejects (22P02) as soon as the array has an element. An empty array becomes `{}`,
 * a valid (empty object) jsonb value that reads back as `[]`, so only non-empty arrays
 * expose a missing `JSON.stringify`. Every jsonb array column gets a non-empty round trip.
 */

const NOW = new Date("2026-01-01T12:00:00.000Z");
const STAMP = "2026-01-01T12:00:00.000Z-0-dev";

const EXERCISES: TemplateExercise[] = [
  { exerciseId: "squat", defaultSetCount: 3, targetReps: 8 },
  { exerciseId: "bench-press", defaultSetCount: 4, notes: "Prise large" },
];

const HINTS: PlantSeasonalHint[] = [
  {
    id: "aaaaaaaa-0000-4000-8000-000000000001",
    seasonKey: "spring",
    monthRangeText: "mars–mai",
    actionText: "Rempoter",
    sortOrder: 0,
  },
  {
    id: "aaaaaaaa-0000-4000-8000-000000000002",
    seasonKey: null,
    monthRangeText: null,
    actionText: "Arroser peu",
    sortOrder: 1,
  },
];

let testDb: TestDatabase | undefined;
let userId: string;

describe("postgres jsonb array columns", () => {
  beforeAll(async () => {
    testDb = await createTestDatabase();
    userId = (
      await createPostgresUserRepository(testDb.db).create({
        id: "10000000-0000-4000-8000-0000000000a1",
        email: "jsonb-arrays@test.local",
        googleSub: null,
        createdAt: NOW,
      })
    ).id;
  });

  afterAll(async () => {
    await testDb?.destroy();
  });

  it("pushes a session template with exercises through fitness sync and pulls it back", async () => {
    const sync = createFitnessSyncService({
      templates: createPostgresFitnessSessionTemplateRepository(testDb!.db),
      scheduled: createPostgresFitnessScheduledSessionRepository(testDb!.db),
      workouts: createPostgresFitnessWorkoutRepository(testDb!.db),
      skips: createPostgresFitnessSkipRepository(testDb!.db),
      settings: createPostgresFitnessSettingsRepository(testDb!.db),
      now: () => NOW,
    });
    const template: FitnessSessionTemplate = {
      id: "11111111-0000-4000-8000-0000000000a1",
      title: "Haut du corps",
      sortOrder: 0,
      templateExercises: EXERCISES,
      deletedAt: null,
      fieldsUpdatedAt: { title: STAMP, templateExercises: STAMP },
    };

    await sync.push(userId, {
      sessionTemplates: [fitnessSessionTemplateToWire(template)],
      scheduledSessions: [],
      workoutLogs: [],
      skipRecords: [],
      settings: [],
    });

    const pulled = await sync.pull(userId, null, 100);
    const saved = pulled.sessionTemplates.find((row) => row.id === template.id);
    expect(saved?.template_exercises).toEqual(EXERCISES);
  });

  it("round-trips a scheduled session exercises snapshot", async () => {
    const repo = createPostgresFitnessScheduledSessionRepository(testDb!.db);
    const scheduled: FitnessScheduledSession = {
      id: "22222222-0000-4000-8000-0000000000a1",
      calendarDate: "2026-01-05",
      sessionTemplateId: "11111111-0000-4000-8000-0000000000a1",
      sortOrder: 0,
      titleSnapshot: "Haut du corps",
      templateExercisesSnapshot: EXERCISES,
      deletedAt: null,
      fieldsUpdatedAt: { calendarDate: STAMP },
    };

    await repo.transaction(userId, (trx) => trx.upsert(userId, scheduled));

    const [saved] = await repo.transaction(userId, (trx) => trx.findByIds(userId, [scheduled.id]));
    expect(saved?.templateExercisesSnapshot).toEqual(EXERCISES);
  });

  it("round-trips workout logged exercises", async () => {
    const repo = createPostgresFitnessWorkoutRepository(testDb!.db);
    const log: FitnessWorkoutLog = {
      id: "33333333-0000-4000-8000-0000000000a1",
      status: "completed",
      calendarDate: "2026-01-05",
      sessionTemplateId: null,
      scheduledSessionId: null,
      title: "Haut du corps",
      startedAt: "2026-01-05T08:00:00.000Z",
      completedAt: "2026-01-05T09:00:00.000Z",
      catalogVersion: 1,
      loggedExercises: [
        {
          exerciseId: "squat",
          nameFrSnapshot: "Squat",
          sets: [{ reps: 8, chargeKg: 60 }, { reps: 6 }],
        },
        { exerciseId: "plank", nameFrSnapshot: "Gainage", sets: [{ durationSeconds: 60 }] },
      ],
      recovery: { sleep: 4, note: "Bien" },
      deletedAt: null,
      fieldsUpdatedAt: { status: STAMP },
    };

    await repo.transaction(userId, (trx) => trx.upsert(userId, log));

    const [saved] = await repo.transaction(userId, (trx) => trx.findByIds(userId, [log.id]));
    expect(saved?.loggedExercises).toEqual(log.loggedExercises);
    expect(saved?.recovery).toEqual(log.recovery);
  });

  it("reads legacy `{}` rows (empty arrays written before the fix) back as empty arrays", async () => {
    const legacy = {
      user_id: userId,
      deleted_at: null,
      fields_updated_at: JSON.stringify({ title: STAMP }),
      server_updated_at: NOW.toISOString(),
    };
    await testDb!.db
      .insertInto("fitness_scheduled_session")
      .values({
        ...legacy,
        id: "22222222-0000-4000-8000-0000000000b2",
        calendar_date: "2026-01-06",
        session_template_id: "11111111-0000-4000-8000-0000000000a1",
        sort_order: 1,
        title_snapshot: "Haut du corps",
        template_exercises_snapshot: "{}",
      })
      .execute();
    await testDb!.db
      .insertInto("fitness_workout_log")
      .values({
        ...legacy,
        id: "33333333-0000-4000-8000-0000000000b2",
        status: "abandoned",
        calendar_date: "2026-01-06",
        title: "Vide",
        started_at: NOW.toISOString(),
        completed_at: null,
        catalog_version: 1,
        logged_exercises: "{}",
        recovery: null,
      })
      .execute();

    const scheduled = await createPostgresFitnessScheduledSessionRepository(testDb!.db).pullSince(
      userId,
      null,
      100,
    );
    const workouts = await createPostgresFitnessWorkoutRepository(testDb!.db).pullSince(
      userId,
      null,
      100,
    );
    expect(scheduled.find((row) => row.id.endsWith("b2"))?.templateExercisesSnapshot).toEqual([]);
    expect(workouts.find((row) => row.id.endsWith("b2"))?.loggedExercises).toEqual([]);
  });

  it("round-trips plant seasonal hints", async () => {
    const repo = createPostgresPlantsGardenPlantRepository(testDb!.db);
    const plant: Plant = {
      id: "44444444-0000-4000-8000-0000000000a1",
      title: "Monstera",
      locationTag: "indoor",
      notes: null,
      careProfileId: null,
      seasonalHints: HINTS,
      deletedAt: null,
      fieldsUpdatedAt: { title: STAMP },
    };

    await repo.transaction(userId, (trx) => trx.upsert(userId, plant));

    const [saved] = await repo.transaction(userId, (trx) => trx.findByIds(userId, [plant.id]));
    expect(saved?.seasonalHints).toEqual(HINTS);
  });

  it("round-trips care profile seasonal hints", async () => {
    const repo = createPostgresPlantsGardenCareProfileRepository(testDb!.db);
    const profile: PlantCareProfile = {
      id: "55555555-0000-4000-8000-0000000000a1",
      title: "Plantes vertes",
      seasonalHints: HINTS,
      deletedAt: null,
      fieldsUpdatedAt: { title: STAMP },
    };

    await repo.transaction(userId, (trx) => trx.upsert(userId, profile));

    const [saved] = await repo.transaction(userId, (trx) => trx.findByIds(userId, [profile.id]));
    expect(saved?.seasonalHints).toEqual(HINTS);
  });
});
