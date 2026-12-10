import { describe, expect, it } from "vitest";

import { createFitnessSyncApply } from "@/application/fitness/sync-apply";
import { createFitnessSyncEngine } from "@/application/sync/fitness-sync-engine";
import type {
  FitnessPullResult,
  FitnessRemoteStore,
} from "@/application/ports/fitness-remote-store";
import {
  fitnessWorkoutLogToWire,
  mergeFitnessWorkoutLog,
  type FitnessWorkoutLog,
  type FitnessWorkoutLogWire,
} from "@/domain/fitness/workout-log";
import { hasFieldsNewerThan } from "@/domain/fitness/merge-lww";
import type { RemoteRowResolution } from "@/application/ports/remote-row-store";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";

/**
 * A fitness write made while a sync request is in flight must survive the response: the server
 * answers with the row as it was sent (push) or as it was before (pull), never with the newer
 * local fields.
 */

const WORKOUT_ID = "33333333-3333-4333-8333-333333333333";
const DEVICE = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const OTHER_DEVICE = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const stamp = (wallMs: number, device = DEVICE) => `${wallMs}-0-${device}`;

function memoryStore<T extends { id: string }>() {
  const rows = new Map<string, T>();
  const queued = new Set<string>();
  return {
    rows,
    queued,
    get: async (id: string) => rows.get(id),
    list: async () => [...rows.values()],
    getInProgress: async () => undefined,
    listForDate: async () => [],
    upsert: async (row: T, options: { enqueue?: boolean } = {}) => {
      rows.set(row.id, structuredClone(row));
      if (options.enqueue !== false) queued.add(row.id);
      return row;
    },
    subscribe: () => () => undefined,
    outbox: async () => [...queued],
    clearOutbox: async (ids: string[]) => {
      for (const id of ids) queued.delete(id);
    },
    // Read, resolve and write in one step, like the IndexedDB transaction.
    resolveRemote: async (
      id: string,
      resolve: (local: T | undefined) => RemoteRowResolution<T>,
    ) => {
      const { row, queued: stillQueued } = resolve(rows.get(id));
      rows.set(row.id, structuredClone(row));
      if (stillQueued) queued.add(row.id);
      else queued.delete(row.id);
    },
  };
}

function setup(remote: FitnessRemoteStore) {
  const meta = new InMemoryItemRepository().meta;
  const workouts = memoryStore<FitnessWorkoutLog>();
  const sync = createFitnessSyncApply({
    templates: memoryStore() as never,
    scheduled: memoryStore() as never,
    workouts: workouts as never,
    skips: memoryStore() as never,
    settings: { ...memoryStore(), get: async () => undefined } as never,
  });
  const engine = createFitnessSyncEngine({
    meta,
    remote,
    sync,
    pullLimit: 50,
    sleep: async () => {},
  });
  return { engine, workouts };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const empty = (): FitnessPullResult => ({
  sessionTemplates: [],
  scheduledSessions: [],
  workoutLogs: [],
  skipRecords: [],
  settings: [],
  cursor: "",
});

const inProgress: FitnessWorkoutLog = {
  id: WORKOUT_ID,
  status: "in_progress",
  calendarDate: "2026-12-10",
  sessionTemplateId: null,
  scheduledSessionId: null,
  title: "Séance libre",
  startedAt: "2026-12-10T10:00:00.000Z",
  completedAt: null,
  catalogVersion: 1,
  loggedExercises: [],
  recovery: null,
  deletedAt: null,
  fieldsUpdatedAt: { status: stamp(1000), title: stamp(1000) },
};

const completed: FitnessWorkoutLog = {
  ...inProgress,
  status: "completed",
  completedAt: "2026-12-10T10:30:00.000Z",
  fieldsUpdatedAt: { ...inProgress.fieldsUpdatedAt, status: stamp(2000), completedAt: stamp(2000) },
};

/** What the server stores and answers: its row merged with what it received. */
const serverMerge = (server: FitnessWorkoutLogWire | undefined, sent: FitnessWorkoutLogWire) =>
  server === undefined ? sent : mergeFitnessWorkoutLog(server, sent);

describe("fitness sync and local edits made during a request", () => {
  it("keeps a workout completed while its push was in flight, and queued to push again", async () => {
    const pushed = deferred<FitnessPullResult>();
    let sent: FitnessWorkoutLogWire[] = [];
    const { engine, workouts } = setup({
      push: async (body) => {
        sent = body.workoutLogs;
        return pushed.promise;
      },
      pull: async () => empty(),
    });
    await workouts.upsert(inProgress);

    const run = engine.run();
    await expect.poll(() => sent.length).toBe(1);
    await workouts.upsert(completed); // « Terminer » while the push is on the wire
    pushed.resolve({ ...empty(), workoutLogs: [serverMerge(undefined, sent[0]!)] });
    await run;

    expect(workouts.rows.get(WORKOUT_ID)).toMatchObject({
      status: "completed",
      completedAt: completed.completedAt,
      fieldsUpdatedAt: completed.fieldsUpdatedAt,
    });
    expect(workouts.queued.has(WORKOUT_ID)).toBe(true);
  });

  it("clears the outbox once the server holds every local field", async () => {
    const { engine, workouts } = setup({
      push: async (body) => ({
        ...empty(),
        workoutLogs: body.workoutLogs.map((w) => serverMerge(undefined, w)),
      }),
      pull: async () => empty(),
    });
    await workouts.upsert(completed);

    await engine.run();

    expect(workouts.rows.get(WORKOUT_ID)?.status).toBe("completed");
    expect(workouts.queued.size).toBe(0);
  });

  it("never lets a pull revert a local edit that is not pushed yet", async () => {
    const pulled = deferred<FitnessPullResult>();
    let pulling = false;
    const { engine, workouts } = setup({
      push: async () => empty(),
      pull: async () => {
        pulling = true;
        return pulled.promise;
      },
    });
    await workouts.upsert(inProgress, { enqueue: false });

    const run = engine.run();
    await expect.poll(() => pulling).toBe(true);
    await workouts.upsert(completed);
    pulled.resolve({ ...empty(), workoutLogs: [fitnessWorkoutLogToWire(inProgress)] });
    await run;

    expect(workouts.rows.get(WORKOUT_ID)?.status).toBe("completed");
    expect(workouts.queued.has(WORKOUT_ID)).toBe(true);
  });

  it("merges newer fields from another device into a row with local edits", async () => {
    const pulled = deferred<FitnessPullResult>();
    let pulling = false;
    const { engine, workouts } = setup({
      push: async () => empty(),
      pull: async () => {
        pulling = true;
        return pulled.promise;
      },
    });
    await workouts.upsert(inProgress, { enqueue: false });

    const run = engine.run();
    await expect.poll(() => pulling).toBe(true);
    await workouts.upsert(completed);
    const renamedElsewhere: FitnessWorkoutLog = {
      ...inProgress,
      title: "Jambes",
      fieldsUpdatedAt: { ...inProgress.fieldsUpdatedAt, title: stamp(3000, OTHER_DEVICE) },
    };
    pulled.resolve({ ...empty(), workoutLogs: [fitnessWorkoutLogToWire(renamedElsewhere)] });
    await run;

    expect(workouts.rows.get(WORKOUT_ID)).toMatchObject({ status: "completed", title: "Jambes" });
    expect(workouts.queued.has(WORKOUT_ID)).toBe(true);
  });

  it("applies pulled rows as they are when nothing local is pending", async () => {
    const renamedElsewhere: FitnessWorkoutLog = {
      ...completed,
      title: "Jambes",
      fieldsUpdatedAt: { ...completed.fieldsUpdatedAt, title: stamp(3000, OTHER_DEVICE) },
    };
    const { engine, workouts } = setup({
      push: async () => empty(),
      pull: async () => ({ ...empty(), workoutLogs: [fitnessWorkoutLogToWire(renamedElsewhere)] }),
    });
    await workouts.upsert(completed, { enqueue: false });

    await engine.run();

    expect(workouts.rows.get(WORKOUT_ID)).toMatchObject({ title: "Jambes", status: "completed" });
    expect(workouts.queued.size).toBe(0);
  });
});

describe("pushed rows the server leaves out of its answer", () => {
  it("are dequeued when nothing changed since, and stay queued when edited since", async () => {
    const pushed = deferred<FitnessPullResult>();
    let sent = 0;
    const { engine, workouts } = setup({
      push: async (body) => {
        sent = body.workoutLogs.length;
        return pushed.promise;
      },
      pull: async () => empty(),
    });
    const other: FitnessWorkoutLog = { ...completed, id: "44444444-4444-4444-8444-444444444444" };
    await workouts.upsert(inProgress);
    await workouts.upsert(other);

    const run = engine.run();
    await expect.poll(() => sent).toBe(2);
    await workouts.upsert(completed);
    pushed.resolve(empty());
    await run;

    expect([...workouts.queued]).toEqual([WORKOUT_ID]);
  });
});

describe("hasFieldsNewerThan", () => {
  const row = (fields: Record<string, string>) => ({ fields_updated_at: fields });

  it("is false when the other row has every field at the same or a later stamp", () => {
    expect(hasFieldsNewerThan(row({ status: "s" }), row({ status: "s" }))).toBe(false);
    expect(hasFieldsNewerThan(row({ status: stamp(1) }), row({ status: stamp(2) }))).toBe(false);
    expect(hasFieldsNewerThan(row({}), row({ status: stamp(2) }))).toBe(false);
  });

  it("is true for a field stamped later, or only here", () => {
    expect(hasFieldsNewerThan(row({ status: stamp(3) }), row({ status: stamp(2) }))).toBe(true);
    expect(hasFieldsNewerThan(row({ completed_at: stamp(1) }), row({}))).toBe(true);
  });
});
