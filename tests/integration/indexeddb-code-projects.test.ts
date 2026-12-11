import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";

import { createIndexedDbCodeProjectsStores } from "@/adapters/indexeddb/code-projects-repositories";
import { openMuniDb, type MuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbItemRepository } from "@/adapters/indexeddb/item-repository";
import { createIndexedDbPendingWriteCounter } from "@/adapters/indexeddb/pending-write-counter";
import { createCodeProjectsSyncEngine } from "@/application/code-projects/sync-engine";
import { codeProgressToWire } from "@/domain/code-progress";
import { inMemoryCodeProjectsRemote } from "../helpers/in-memory-code-projects-server";
import {
  DEVICE_ONE,
  DEVICE_TWO,
  PROJECT_ID,
  buildProgress,
  buildProject,
  stampOn,
} from "../unit/code-projects/fixtures";

/** 020 contract § Tests, item 9: local rows against server rows, on IndexedDB. */

let counter = 0;
const freshName = () => `muni-code-projects-${Date.now()}-${counter++}`;

function device(db: MuniDb, remote: ReturnType<typeof inMemoryCodeProjectsRemote>) {
  const stores = createIndexedDbCodeProjectsStores(db);
  const engine = createCodeProjectsSyncEngine({
    meta: createIndexedDbItemRepository(db).meta,
    remote,
    stores,
    pullLimit: 100,
    sleep: async () => undefined,
  });
  return { stores, engine };
}

describe("IndexedDB code-projects stores (020)", () => {
  it("lists live rows, reads a project's days through its index, and queues writes", async () => {
    const db = await openMuniDb(freshName());
    const { projects, progress } = createIndexedDbCodeProjectsStores(db);
    let notified = 0;
    progress.subscribe(() => notified++);

    await projects.upsert(buildProject());
    const today = await buildProgress({ progressOn: "2026-12-10" });
    const removed = await buildProgress({
      progressOn: "2026-12-09",
      deletedAt: "2026-12-10T09:00:00.000Z",
    });
    const other = await buildProgress({
      projectId: "00000000-0000-4000-8000-000000000002",
      progressOn: "2026-12-10",
    });
    for (const row of [today, removed, other]) await progress.upsert(row);

    expect((await progress.listByProject(PROJECT_ID)).map((row) => row.id)).toEqual([today.id]);
    expect(await progress.listByProject(PROJECT_ID, true)).toHaveLength(2);
    expect(await progress.list()).toHaveLength(2);
    expect(notified).toBe(3);
    expect(await createIndexedDbPendingWriteCounter(db).countPendingWrites()).toBe(4);

    await progress.clearOutbox([today.id, removed.id, other.id]);
    await projects.clearOutbox([PROJECT_ID]);
    expect(await createIndexedDbPendingWriteCounter(db).countPendingWrites()).toBe(0);
    db.close();
  });

  it("keeps a note edited after a push when an older server row arrives", async () => {
    const db = await openMuniDb(freshName());
    const remote = inMemoryCodeProjectsRemote();
    const { stores, engine } = device(db, remote);

    await stores.projects.upsert(
      buildProject({ fieldsUpdatedAt: { name: stampOn(DEVICE_ONE, 1) } }),
    );
    const recorded = await buildProgress({
      fieldsUpdatedAt: { note: stampOn(DEVICE_ONE, 2), deletedAt: stampOn(DEVICE_ONE, 2) },
    });
    await stores.progress.upsert(recorded);
    await engine.run();
    expect(await stores.progress.outbox()).toEqual([]);
    const older = remote.repository.progress.get(`u1:${recorded.id}`)!;

    // The note is written here while the server still holds the row without it…
    await stores.progress.upsert({
      ...recorded,
      note: "refonte du login",
      fieldsUpdatedAt: { ...recorded.fieldsUpdatedAt, note: stampOn(DEVICE_ONE, 3) },
    });
    // …then that older server row comes back (a pull that crossed the edit).
    await stores.progress.resolveRemote(older.id, (local) => {
      expect(local?.note).toBe("refonte du login");
      return { row: local!, queued: true };
    });
    await engine.run();

    expect((await stores.progress.get(recorded.id))?.note).toBe("refonte du login");
    expect(remote.repository.progress.get(`u1:${recorded.id}`)?.note).toBe("refonte du login");
    db.close();
  });

  it("converges when two devices record the same project and day offline", async () => {
    const remote = inMemoryCodeProjectsRemote();
    const one = device(await openMuniDb(freshName()), remote);
    const two = device(await openMuniDb(freshName()), remote);

    await one.stores.projects.upsert(
      buildProject({ fieldsUpdatedAt: { name: stampOn(DEVICE_ONE, 1) } }),
    );
    await one.engine.run();
    await two.engine.run();
    expect(await two.stores.projects.get(PROJECT_ID)).toBeDefined();

    // Both devices tap « Avancé aujourd'hui » offline: same derived id, different stamps.
    const onOne = await buildProgress({
      createdAt: "2026-12-10T20:00:00.000Z",
      fieldsUpdatedAt: {
        projectId: stampOn(DEVICE_ONE, 10),
        progressOn: stampOn(DEVICE_ONE, 10),
        note: stampOn(DEVICE_ONE, 10),
        deletedAt: stampOn(DEVICE_ONE, 10),
      },
    });
    const onTwo = await buildProgress({
      createdAt: "2026-12-10T21:00:00.000Z",
      note: "refonte du login",
      fieldsUpdatedAt: {
        projectId: stampOn(DEVICE_TWO, 20),
        progressOn: stampOn(DEVICE_TWO, 20),
        note: stampOn(DEVICE_TWO, 20),
        deletedAt: stampOn(DEVICE_TWO, 20),
      },
    });
    expect(onOne.id).toBe(onTwo.id);
    await one.stores.progress.upsert(onOne);
    await two.stores.progress.upsert(onTwo);

    await one.engine.run();
    await two.engine.run();
    await one.engine.run();

    const days = [...remote.repository.progress.values()].filter(
      (row) => row.project_id === PROJECT_ID,
    );
    expect(days).toHaveLength(1);
    const onDeviceOne = await one.stores.progress.listByProject(PROJECT_ID);
    const onDeviceTwo = await two.stores.progress.listByProject(PROJECT_ID);
    expect(onDeviceOne).toHaveLength(1);
    expect(onDeviceTwo).toHaveLength(1);
    expect(onDeviceOne[0]?.note).toBe("refonte du login");
    expect(codeProgressToWire(onDeviceOne[0]!)).toEqual(codeProgressToWire(onDeviceTwo[0]!));
    expect(await one.stores.progress.outbox()).toEqual([]);
    expect(await two.stores.progress.outbox()).toEqual([]);
  });
});
