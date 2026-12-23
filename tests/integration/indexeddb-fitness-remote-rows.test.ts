import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";

import { openMuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbFitnessWorkoutRepository } from "@/adapters/indexeddb/fitness-workout-repository";
import { createIndexedDbFitnessSessionTemplateRepository } from "@/adapters/indexeddb/fitness-session-template-repository";
import { createIndexedDbFitnessScheduledSessionRepository } from "@/adapters/indexeddb/fitness-scheduled-session-repository";
import { createIndexedDbFitnessSkipRepository } from "@/adapters/indexeddb/fitness-skip-repository";
import { createIndexedDbFitnessSettingsRepository } from "@/adapters/indexeddb/fitness-settings-repository";
import { createFitnessSyncApply } from "@/application/fitness/sync-apply";
import {
  defaultFitnessUserSettings,
  fitnessWorkoutLogToWire,
  type FitnessWorkoutLog,
} from "@/domain/fitness/workout-log";

let counter = 0;
const freshName = () => `muni-fitness-remote-${Date.now()}-${counter++}`;

const ID = "33333333-3333-4333-8333-333333333333";
const stamp = (wallMs: number) => `${wallMs}-0-dddddddd-dddd-4ddd-8ddd-dddddddddddd`;

const inProgress: FitnessWorkoutLog = {
  id: ID,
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

describe("IndexedDB fitness stores: server rows", () => {
  it("resolve a server row in one transaction: a local write issued meanwhile lands after it", async () => {
    const db = await openMuniDb(freshName());
    const workouts = createIndexedDbFitnessWorkoutRepository(db);
    await workouts.upsert(inProgress, { enqueue: false });

    let seen: FitnessWorkoutLog | undefined;
    const resolving = workouts.resolveRemote(ID, (local) => {
      seen = local;
      return { row: inProgress, queued: false };
    });
    const completing = workouts.upsert(completed); // « Terminer » as the answer is written
    await Promise.all([resolving, completing]);

    expect(seen?.status).toBe("in_progress");
    expect((await workouts.get(ID))?.status).toBe("completed");
    expect(await workouts.outbox()).toEqual([ID]);
    db.close();
  });

  it("queues or dequeues the row as resolved", async () => {
    const db = await openMuniDb(freshName());
    const workouts = createIndexedDbFitnessWorkoutRepository(db);
    let notified = 0;
    workouts.subscribe(() => notified++);
    await workouts.upsert(inProgress);

    await workouts.resolveRemote(ID, () => ({ row: completed, queued: false }));
    expect(await workouts.outbox()).toEqual([]);
    expect((await workouts.get(ID))?.status).toBe("completed");

    await workouts.resolveRemote(ID, (local) => ({ row: local!, queued: true }));
    expect(await workouts.outbox()).toEqual([ID]);
    expect(notified).toBe(3);
    db.close();
  });

  it("keep a completion written while a pulled row is applied", async () => {
    const db = await openMuniDb(freshName());
    const workouts = createIndexedDbFitnessWorkoutRepository(db);
    let racing: Promise<unknown> | undefined;
    // The person completes the workout at the worst moment: as the pulled row is being applied.
    const racingWorkouts = {
      ...workouts,
      resolveRemote: (
        id: string,
        resolve: Parameters<typeof workouts.resolveRemote>[1],
      ): Promise<void> => {
        const resolving = workouts.resolveRemote(id, resolve);
        racing ??= workouts.upsert(completed);
        return resolving;
      },
    };
    const sync = createFitnessSyncApply({
      templates: createIndexedDbFitnessSessionTemplateRepository(db),
      scheduled: createIndexedDbFitnessScheduledSessionRepository(db),
      workouts: racingWorkouts,
      skips: createIndexedDbFitnessSkipRepository(db),
      settings: createIndexedDbFitnessSettingsRepository(db),
    });
    await workouts.upsert(inProgress, { enqueue: false });

    await sync.applyRemote({
      sessionTemplates: [],
      scheduledSessions: [],
      workoutLogs: [fitnessWorkoutLogToWire(inProgress)],
      skipRecords: [],
      settings: [],
    });
    await racing;

    expect((await workouts.get(ID))?.status).toBe("completed");
    expect(await workouts.outbox()).toEqual([ID]);
    db.close();
  });

  it("resolve the settings row by its id", async () => {
    const db = await openMuniDb(freshName());
    const settings = createIndexedDbFitnessSettingsRepository(db);
    const row = defaultFitnessUserSettings();
    await settings.upsert(row);

    await settings.resolveRemote(row.id, (local) => ({
      row: { ...local!, chargeUnit: "lb" },
      queued: false,
    }));

    expect((await settings.get())?.chargeUnit).toBe("lb");
    expect(await settings.outbox()).toEqual([]);
    db.close();
  });

  it("change a workout in one transaction: two writes at once both stay, queued, each told", async () => {
    const db = await openMuniDb(freshName());
    const workouts = createIndexedDbFitnessWorkoutRepository(db);
    await workouts.upsert(inProgress, { enqueue: false });
    let told = 0;
    workouts.subscribe(() => (told += 1));

    await Promise.all([
      workouts.update(ID, (row) => ({ ...row, title: "Jambes" })),
      workouts.update(ID, (row) => ({ ...row, status: "completed" })),
    ]);
    expect(await workouts.get(ID)).toMatchObject({ title: "Jambes", status: "completed" });
    expect(await workouts.outbox()).toEqual([ID]);
    expect(told).toBe(2);

    await workouts.clearOutbox([ID]);
    const same = await workouts.update(ID, () => null);
    expect(same!.after).toBe(same!.before);
    await expect(
      workouts.update(ID, () => {
        throw new Error("refused");
      }),
    ).rejects.toThrow("refused");
    expect(await workouts.update("00000000-0000-4000-8000-00000000ffff", (row) => row)).toBe(
      undefined,
    );
    expect(await workouts.outbox()).toEqual([]);
    expect(told).toBe(2);
    db.close();
  });
});
