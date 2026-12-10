import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";

import { openMuniDb, type MuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbMusicPracticeCompositionRepository } from "@/adapters/indexeddb/music-practice-composition-repository";
import { createIndexedDbMusicPracticeDjSetRepository } from "@/adapters/indexeddb/music-practice-dj-set-repository";
import { createIndexedDbMusicPracticeExerciseRepository } from "@/adapters/indexeddb/music-practice-exercise-repository";
import { createIndexedDbMusicPracticeInstrumentRepository } from "@/adapters/indexeddb/music-practice-instrument-repository";
import { createIndexedDbMusicPracticeLearningPieceRepository } from "@/adapters/indexeddb/music-practice-learning-piece-repository";
import { createIndexedDbMusicPracticeLogRepository } from "@/adapters/indexeddb/music-practice-log-repository";
import { createIndexedDbMusicPracticePlanRepository } from "@/adapters/indexeddb/music-practice-plan-repository";
import { createIndexedDbPlantsGardenCareEventRepository } from "@/adapters/indexeddb/plants-garden-care-event-repository";
import { createIndexedDbPlantsGardenCareProfileRepository } from "@/adapters/indexeddb/plants-garden-care-profile-repository";
import { createIndexedDbPlantsGardenCultureRepository } from "@/adapters/indexeddb/plants-garden-culture-repository";
import { createIndexedDbPlantsGardenMilestoneRepository } from "@/adapters/indexeddb/plants-garden-milestone-repository";
import { createIndexedDbPlantsGardenPlantRepository } from "@/adapters/indexeddb/plants-garden-plant-repository";
import { createIndexedDbMemoriesGrowthStores } from "@/adapters/indexeddb/memories-growth-repositories";
import type { RemoteRowResolution } from "@/application/ports/remote-row-store";

/** A row in any synced store: the adapters store it as given. */
type Row = { id: string; title: string; deletedAt: null };

/** What the test needs of a synced IndexedDB store, whatever its own write method is called. */
type SyncedStore = {
  get(id: string): Promise<Row | undefined>;
  write(row: Row): Promise<unknown>;
  outbox(): Promise<string[]>;
  resolveRemote(
    id: string,
    resolve: (local: Row | undefined) => RemoteRowResolution<Row>,
  ): Promise<void>;
  subscribe(listener: () => void): () => void;
};

type Upserting = {
  get(id: string): Promise<unknown>;
  upsert(row: never, options?: { enqueue?: boolean }): Promise<unknown>;
  outbox(): Promise<string[]>;
  resolveRemote(id: string, resolve: never): Promise<void>;
  subscribe(listener: () => void): unknown;
};

/** Writes through `upsert`, queued unless `{ enqueue: false }`, like the use cases. */
function upserting(store: Upserting, enqueue = true): SyncedStore {
  return {
    get: (id) => store.get(id) as Promise<Row | undefined>,
    write: (row) => store.upsert(row as never, { enqueue }),
    outbox: () => store.outbox(),
    resolveRemote: (id, resolve) => store.resolveRemote(id, resolve as never),
    subscribe: (listener) => store.subscribe(listener) as () => void,
  };
}

const STORES: [string, (db: MuniDb) => Upserting][] = [
  ["music compositions", createIndexedDbMusicPracticeCompositionRepository],
  ["DJ sets", createIndexedDbMusicPracticeDjSetRepository],
  ["practice instruments", createIndexedDbMusicPracticeInstrumentRepository],
  ["practice exercises", createIndexedDbMusicPracticeExerciseRepository],
  ["practice plans", createIndexedDbMusicPracticePlanRepository],
  ["practice logs", createIndexedDbMusicPracticeLogRepository],
  ["learning pieces", createIndexedDbMusicPracticeLearningPieceRepository],
  ["plants", createIndexedDbPlantsGardenPlantRepository],
  ["plant care events", createIndexedDbPlantsGardenCareEventRepository],
  ["plant care profiles", createIndexedDbPlantsGardenCareProfileRepository],
  ["vegetable cultures", createIndexedDbPlantsGardenCultureRepository],
  ["vegetable milestones", createIndexedDbPlantsGardenMilestoneRepository],
  ["souvenirs", (db) => createIndexedDbMemoriesGrowthStores(db).souvenirs],
  ["goals", (db) => createIndexedDbMemoriesGrowthStores(db).goals],
  ["goal check-ins", (db) => createIndexedDbMemoriesGrowthStores(db).goalCheckins],
  ["achievements", (db) => createIndexedDbMemoriesGrowthStores(db).achievements],
];

let counter = 0;
const freshName = () => `muni-remote-rows-${Date.now()}-${counter++}`;

const ID = "44444444-4444-4444-8444-444444444444";
const served: Row = { id: ID, title: "server", deletedAt: null };
const edited: Row = { id: ID, title: "edited here", deletedAt: null };

describe.each(STORES)("IndexedDB %s: server rows", (_name, create) => {
  it("resolves a server row in one transaction: a local write issued meanwhile lands after it", async () => {
    const db = await openMuniDb(freshName());
    const store = upserting(create(db));
    await upserting(create(db), false).write(served);

    let seen: Row | undefined;
    const resolving = store.resolveRemote(ID, (local) => {
      seen = local;
      return { row: served, queued: false };
    });
    const editing = store.write(edited); // the person edits the row as the answer is written
    await Promise.all([resolving, editing]);

    expect(seen?.title).toBe("server");
    expect((await store.get(ID))?.title).toBe("edited here");
    expect(await store.outbox()).toEqual([ID]);
    db.close();
  });

  it("queues or dequeues the row as resolved, and tells its listeners", async () => {
    const db = await openMuniDb(freshName());
    const store = upserting(create(db));
    let notified = 0;
    store.subscribe(() => notified++);
    await store.write(edited);

    await store.resolveRemote(ID, () => ({ row: served, queued: false }));
    expect(await store.outbox()).toEqual([]);
    expect((await store.get(ID))?.title).toBe("server");

    await store.resolveRemote(ID, (local) => ({ row: local!, queued: true }));
    expect(await store.outbox()).toEqual([ID]);
    expect(notified).toBe(3);
    db.close();
  });

  it("writes nothing when the resolution throws", async () => {
    const db = await openMuniDb(freshName());
    const store = upserting(create(db));
    await store.write(edited);

    await expect(
      store.resolveRemote(ID, () => {
        throw new Error("bad row");
      }),
    ).rejects.toThrow("bad row");

    expect((await store.get(ID))?.title).toBe("edited here");
    expect(await store.outbox()).toEqual([ID]);
    db.close();
  });
});
