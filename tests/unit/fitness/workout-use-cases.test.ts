import { describe, expect, it } from "vitest";

import { createFitnessWorkoutUseCases } from "@/application/fitness/workout";
import { compareHlc } from "@/domain/clock";
import type { FitnessSessionTemplate } from "@/domain/fitness/session-template";
import type { FitnessScheduledSession } from "@/domain/fitness/scheduled-session";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";

import { updateStoredRow } from "../../helpers/memory-synced-store";

function memoryWorkoutRepo() {
  const store = new Map<string, FitnessWorkoutLog>();
  return {
    get: (id: string) => Promise.resolve(store.get(id)),
    getInProgress: () =>
      Promise.resolve(
        [...store.values()].find((w) => w.status === "in_progress" && w.deletedAt === null),
      ),
    list: () => Promise.resolve([...store.values()].filter((w) => w.deletedAt === null)),
    upsert: async (row: FitnessWorkoutLog, _opts?: { enqueue?: boolean }) => {
      store.set(row.id, row);
      return row;
    },
    update: async (id: string, change: (row: FitnessWorkoutLog) => FitnessWorkoutLog | null) =>
      updateStoredRow(store, id, change),
    subscribe: () => () => undefined,
    outbox: () => Promise.resolve([]),
    clearOutbox: () => Promise.resolve(),
    _store: store,
  };
}

const meta = {
  data: new Map<string, unknown>(),
  get: async (key: string) => meta.data.get(key) as never,
  set: async (key: string, value: unknown) => {
    meta.data.set(key, value);
  },
};

const catalog = {
  getVersion: async () => 2,
  getById: async (id: string) => ({ id, nameFr: `Exercice ${id}`, muscleGroups: [] }),
};

const TEMPLATE: FitnessSessionTemplate = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Push",
  sortOrder: 0,
  templateExercises: [{ exerciseId: "ex-1", defaultSetCount: 2, targetReps: 8 }],
  deletedAt: null,
  fieldsUpdatedAt: {},
};

const SCHEDULED: FitnessScheduledSession = {
  id: "22222222-2222-4222-8222-222222222222",
  calendarDate: "2026-06-15",
  sessionTemplateId: TEMPLATE.id,
  sortOrder: 0,
  titleSnapshot: null,
  templateExercisesSnapshot: null,
  deletedAt: null,
  fieldsUpdatedAt: {},
};

describe("fitness workout use cases", () => {
  const now = () => Date.parse("2026-06-15T10:00:00.000Z");
  let idSeq = 0;

  function createUc() {
    const workouts = memoryWorkoutRepo();
    const skips = {
      list: async () => [],
      upsert: async (row: unknown) => row,
      subscribe: () => () => undefined,
      outbox: async () => [],
      clearOutbox: async () => {},
    };
    const settings = {
      get: async () => undefined,
      upsert: async (row: unknown) => row,
      subscribe: () => () => undefined,
    };
    const scheduled = {
      get: async (id: string) => (id === SCHEDULED.id ? SCHEDULED : undefined),
      list: async () => [SCHEDULED],
      listForDate: async () => [SCHEDULED],
      upsert: async (row: unknown) => row,
      subscribe: () => () => undefined,
      outbox: async () => [],
      clearOutbox: async () => {},
    };
    const templates = {
      get: async (id: string) => (id === TEMPLATE.id ? TEMPLATE : undefined),
      list: async () => [TEMPLATE],
      upsert: async (row: unknown) => row,
      subscribe: () => () => undefined,
      outbox: async () => [],
      clearOutbox: async () => {},
    };
    const uc = createFitnessWorkoutUseCases({
      workouts: workouts as never,
      templates: templates as never,
      scheduled: scheduled as never,
      skips: skips as never,
      settings: settings as never,
      catalog: catalog as never,
      meta,
      idGenerator: { newId: () => `00000000-0000-4000-8000-${String(++idSeq).padStart(12, "0")}` },
      now,
      titles: { freeWorkout: "Séance libre", untitled: "Séance" },
    });
    return { uc, workouts };
  }

  it("starts free workout and completes it", async () => {
    const { uc } = createUc();
    const started = await uc.startFreeWorkout();
    expect(started.status).toBe("in_progress");
    const done = await uc.completeWorkout(started.id);
    expect(done.status).toBe("completed");
    expect((await uc.listWorkouts()).length).toBe(1);
  });

  it("leaves a finished workout as it is when Terminé or Abandonner is tapped again", async () => {
    const { uc } = createUc();
    const started = await uc.startFreeWorkout();
    const done = await uc.completeWorkout(started.id);

    expect(await uc.completeWorkout(started.id)).toEqual(done);
    expect(await uc.abandonWorkout(started.id)).toEqual(done);
    expect((await uc.getWorkout(started.id))?.status).toBe("completed");
  });

  it("starts from template, updates sets, abandons, skips, deletes", async () => {
    const { uc, workouts } = createUc();
    const fromPlan = await uc.startWorkoutFromTemplate(TEMPLATE, SCHEDULED);
    expect(fromPlan.loggedExercises[0]?.sets).toHaveLength(2);
    await expect(uc.startFreeWorkout()).rejects.toThrow(/WORKOUT_IN_PROGRESS/);
    await uc.abandonWorkout(fromPlan.id);
    await uc.skipScheduledSession(SCHEDULED.id, "  fatigue  ");
    const free = await uc.startFreeWorkout();
    await uc.updateLoggedExercises(free.id, [
      {
        exerciseId: "ex-1",
        nameFrSnapshot: "Pompes",
        sets: [{ reps: 10 }],
      },
    ]);
    await uc.updateRecovery(free.id, { sleep: 4, energy: 3 });
    await uc.completeWorkout(free.id);
    await uc.deleteWorkout(free.id);
    expect((await workouts.get(free.id))?.deletedAt).not.toBeNull();
  });

  it("saves every valid field when one set holds an out-of-range value", async () => {
    const { uc, workouts } = createUc();
    const started = await uc.startFreeWorkout();

    const saved = await uc.updateLoggedExercises(started.id, [
      {
        exerciseId: "souleve-de-terre",
        nameFrSnapshot: "Soulevé de terre",
        sets: [
          { reps: 8, chargeKg: 100, rpe: 11 },
          { reps: 6, chargeKg: 110, rpe: 8 },
        ],
      },
      { exerciseId: "pompes", nameFrSnapshot: "Pompes", sets: [{ reps: 8.5 }, { reps: 12 }] },
    ]);

    const expected = [
      [
        { reps: 8, chargeKg: 100 },
        { reps: 6, chargeKg: 110, rpe: 8 },
      ],
      [{}, { reps: 12 }],
    ];
    expect(saved.loggedExercises.map((exercise) => exercise.sets)).toEqual(expected);
    const stored = await workouts.get(started.id);
    expect(stored?.loggedExercises.map((exercise) => exercise.sets)).toEqual(expected);
  });

  it("runs concurrent saves one after the other: the last one wins, stamped later", async () => {
    const { uc, workouts } = createUc();
    const started = await uc.startFreeWorkout();
    const upsert = workouts.upsert;
    let calls = 0;
    // The first write is slow, as an IndexedDB transaction can be.
    workouts.upsert = async (row, options) => {
      calls += 1;
      if (calls === 1) await new Promise((resolve) => setTimeout(resolve, 20));
      return upsert(row, options);
    };
    const sets = (reps: number) => [
      { exerciseId: "pompes", nameFrSnapshot: "Pompes", sets: [{ reps }] },
    ];

    const [first, second] = await Promise.all([
      uc.updateLoggedExercises(started.id, sets(5)),
      uc.updateLoggedExercises(started.id, sets(6)),
    ]);

    expect((await workouts.get(started.id))?.loggedExercises[0]?.sets).toEqual([{ reps: 6 }]);
    expect(
      compareHlc(second.fieldsUpdatedAt.loggedExercises!, first.fieldsUpdatedAt.loggedExercises!),
    ).toBe(1);
  });

  it("brings a deleted workout back, with a later stamp than its deletion (A4)", async () => {
    const { uc, workouts } = createUc();
    const started = await uc.startFreeWorkout();
    await uc.completeWorkout(started.id);
    await uc.deleteWorkout(started.id);
    const deleted = await workouts.get(started.id);
    expect(await uc.listWorkouts()).toEqual([]);

    const restored = await uc.restoreWorkout(started.id);

    expect(restored?.deletedAt).toBeNull();
    expect((await uc.listWorkouts()).map((w) => [w.id, w.status])).toEqual([
      [started.id, "completed"],
    ]);
    expect(
      compareHlc(restored!.fieldsUpdatedAt.deletedAt!, deleted!.fieldsUpdatedAt.deletedAt!),
    ).toBe(1);
    expect(await uc.restoreWorkout("ffffffff-ffff-4fff-8fff-ffffffffffff")).toBeUndefined();
  });

  it("applies remote workouts without enqueue", async () => {
    const { uc } = createUc();
    const remote: FitnessWorkoutLog = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      status: "completed",
      calendarDate: "2026-06-01",
      sessionTemplateId: null,
      scheduledSessionId: null,
      title: "Remote",
      startedAt: "2026-06-01T10:00:00.000Z",
      completedAt: "2026-06-01T11:00:00.000Z",
      catalogVersion: 1,
      loggedExercises: [],
      recovery: null,
      deletedAt: null,
      fieldsUpdatedAt: { status: "s0" },
    };
    await uc.applyRemoteWorkouts([remote]);
    expect((await uc.getWorkout(remote.id))?.title).toBe("Remote");
  });
});
