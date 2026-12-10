import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createUuidIdGenerator } from "@/adapters/browser/id-generator";
import { createIndexedDbFitnessWorkoutRepository } from "@/adapters/indexeddb/fitness-workout-repository";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import { startFitnessSyncServer, type FitnessSyncServer } from "../helpers/fitness-sync-devices";

/**
 * A6: each fitness table is paged on its own (100 rows). A table that fills a page must not
 * move the pull cursor past rows of the other tables, nor past its own next page.
 */

let server: FitnessSyncServer;

beforeAll(async () => {
  server = await startFitnessSyncServer("pages@fitness.test");
});

afterAll(async () => {
  await server?.stop();
});

beforeEach(async () => {
  await server.clear();
});

function workout(id: string, index: number): FitnessWorkoutLog {
  const day = String((index % 28) + 1).padStart(2, "0");
  return {
    id,
    status: "completed",
    calendarDate: `2026-11-${day}`,
    sessionTemplateId: null,
    scheduledSessionId: null,
    title: `Séance ${index + 1}`,
    startedAt: `2026-11-${day}T10:00:00.000Z`,
    completedAt: `2026-11-${day}T11:00:00.000Z`,
    catalogVersion: 1,
    loggedExercises: [],
    recovery: null,
    deletedAt: null,
    fieldsUpdatedAt: { status: `${Date.now()}-${index}-device-a` },
  };
}

describe("fitness pull pages (A6)", () => {
  it("skips no row of a table when another table fills a page", async () => {
    const a = await server.device("device-a");
    const b = await server.device("device-b");

    // 120 workouts logged on device A (a long history), pushed in one sync…
    const workouts = createIndexedDbFitnessWorkoutRepository(a.db);
    const ids = createUuidIdGenerator();
    const workoutIds: string[] = [];
    for (let index = 0; index < 120; index++) {
      const log = workout(ids.newId(), index);
      workoutIds.push(log.id);
      await workouts.upsert(log);
    }
    await a.sync();
    // …then two séances created later, in another sync.
    const push = await a.fitness.sessionTemplateUseCases.createTemplate({ title: "Push" });
    const pull = await a.fitness.sessionTemplateUseCases.createTemplate({ title: "Pull" });
    await a.sync();

    // Device B starts from nothing: its first sync pages through everything.
    await b.sync();
    const onB = await b.fitness.workoutUseCases.listWorkouts();
    expect(onB).toHaveLength(120);
    expect(new Set(onB.map((w) => w.id))).toEqual(new Set(workoutIds));
    expect(
      (await b.fitness.sessionTemplateUseCases.listTemplates()).map((t) => t.id).sort(),
    ).toEqual([push.id, pull.id].sort());
  });

  it("gives each row of one push its own server time, so a page never ends inside a tie", async () => {
    const a = await server.device("device-a");
    const workouts = createIndexedDbFitnessWorkoutRepository(a.db);
    const ids = createUuidIdGenerator();
    for (let index = 0; index < 150; index++) await workouts.upsert(workout(ids.newId(), index));
    await a.sync();

    const stamps = await server.testDb.db
      .selectFrom("fitness_workout_log")
      .select("server_updated_at")
      .execute();
    const distinct = new Set(stamps.map((row) => new Date(row.server_updated_at).getTime()));
    expect(distinct.size).toBe(150);
  });
});
