import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { startFitnessSyncServer, type FitnessSyncServer } from "../helpers/fitness-sync-devices";

/** A4: deleting a logged workout is a soft delete that syncs, and so is its undo. */

let server: FitnessSyncServer;

beforeAll(async () => {
  server = await startFitnessSyncServer("delete@fitness.test");
});

afterAll(async () => {
  await server?.stop();
});

beforeEach(async () => {
  await server.clear();
});

describe("deleting a logged workout across two devices (A4)", () => {
  it("removes it from both devices, and undo brings it back on both", async () => {
    const a = await server.device("device-a");
    const b = await server.device("device-b");
    const started = await a.fitness.workoutUseCases.startFreeWorkout();
    await a.fitness.workoutUseCases.completeWorkout(started.id);
    await a.sync();
    await b.sync();
    expect((await b.fitness.workoutUseCases.listWorkouts()).map((w) => w.id)).toEqual([started.id]);

    await a.fitness.workoutUseCases.deleteWorkout(started.id);
    await a.sync();
    await b.sync();
    expect(await a.fitness.workoutUseCases.listWorkouts()).toEqual([]);
    expect(await b.fitness.workoutUseCases.listWorkouts()).toEqual([]);
    const stored = await server.testDb.db
      .selectFrom("fitness_workout_log")
      .select(["id", "deleted_at"])
      .execute();
    expect(stored).toHaveLength(1);
    expect(stored[0].deleted_at).not.toBeNull();

    await a.fitness.workoutUseCases.restoreWorkout(started.id);
    await a.sync();
    await b.sync();
    for (const side of [a, b]) {
      const listed = await side.fitness.workoutUseCases.listWorkouts();
      expect(listed.map((w) => [w.id, w.status, w.deletedAt])).toEqual([
        [started.id, "completed", null],
      ]);
    }
  });

  it("keeps a deletion made offline when the other device edited the workout meanwhile", async () => {
    const a = await server.device("device-a");
    const b = await server.device("device-b");
    const started = await a.fitness.workoutUseCases.startFreeWorkout();
    await a.fitness.workoutUseCases.completeWorkout(started.id);
    await a.sync();
    await b.sync();

    await b.fitness.workoutUseCases.updateLoggedExercises(started.id, [
      { exerciseId: "pompes", nameFrSnapshot: "Pompes", sets: [{ reps: 10 }] },
    ]);
    await a.fitness.workoutUseCases.deleteWorkout(started.id);
    await b.sync();
    await a.sync();
    await b.sync();

    for (const side of [a, b]) {
      expect(await side.fitness.workoutUseCases.listWorkouts()).toEqual([]);
      const row = await side.fitness.workoutUseCases.getWorkout(started.id);
      expect(row?.loggedExercises[0]?.sets).toEqual([{ reps: 10 }]);
    }
  });
});
