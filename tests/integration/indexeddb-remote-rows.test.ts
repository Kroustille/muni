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
import { createIndexedDbItemRepository } from "@/adapters/indexeddb/item-repository";
import { createIndexedDbBookQuoteRepository } from "@/adapters/indexeddb/book-quote-repository";
import { createIndexedDbMovieQuoteRepository } from "@/adapters/indexeddb/movie-quote-repository";
import { createIndexedDbCookbookRepository } from "@/adapters/indexeddb/cookbook-repository";
import type { RemoteRowResolution } from "@/application/ports/remote-row-store";

/** A row in any synced store: the adapters store it as given (quotes notify by their item). */
type Row = { id: string; title: string; deletedAt: null; bookItemId: string; movieItemId: string };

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
  subscribe(...args: never[]): unknown;
};

/**
 * Writes through `upsert`, queued unless `{ enqueue: false }`, like the use cases. `scope` is the
 * key a store notifies by, if any (a quote's book or film).
 */
function upserting(
  create: (db: MuniDb) => Upserting,
  scope?: keyof Row,
): (db: MuniDb, enqueue?: boolean) => SyncedStore {
  return (db, enqueue = true) => {
    const store = create(db);
    return {
      get: (id) => store.get(id) as Promise<Row | undefined>,
      write: (row) => store.upsert(row as never, { enqueue }),
      outbox: () => store.outbox(),
      resolveRemote: (id, resolve) => store.resolveRemote(id, resolve as never),
      subscribe: (listener) =>
        (scope === undefined
          ? store.subscribe(listener as never)
          : store.subscribe(edited[scope] as never, listener as never)) as () => void,
    };
  };
}

/**
 * The item store writes through `put`. The quote keys are no item's: an item row holding them
 * would hold a newer build's values, which stay queued for that build (025 release 1).
 */
function items(db: MuniDb, enqueue = true): SyncedStore {
  const store = createIndexedDbItemRepository(db);
  return {
    get: (id) => store.get(id) as Promise<Row | undefined>,
    write: ({ bookItemId: _book, movieItemId: _movie, ...row }) =>
      store.put(row as never, { enqueue }),
    outbox: () => store.outbox(),
    resolveRemote: (id, resolve) => store.resolveRemote(id, resolve as never),
    subscribe: (listener) => store.subscribe(listener),
  };
}

const STORES: [string, (db: MuniDb, enqueue?: boolean) => SyncedStore][] = [
  ["list items", items],
  ["book quotes", upserting(createIndexedDbBookQuoteRepository, "bookItemId")],
  ["movie quotes", upserting(createIndexedDbMovieQuoteRepository, "movieItemId")],
  ["cookbooks", upserting(createIndexedDbCookbookRepository)],
  ["music compositions", upserting(createIndexedDbMusicPracticeCompositionRepository)],
  ["DJ sets", upserting(createIndexedDbMusicPracticeDjSetRepository)],
  ["practice instruments", upserting(createIndexedDbMusicPracticeInstrumentRepository)],
  ["practice exercises", upserting(createIndexedDbMusicPracticeExerciseRepository)],
  ["practice plans", upserting(createIndexedDbMusicPracticePlanRepository)],
  ["practice logs", upserting(createIndexedDbMusicPracticeLogRepository)],
  ["learning pieces", upserting(createIndexedDbMusicPracticeLearningPieceRepository)],
  ["plants", upserting(createIndexedDbPlantsGardenPlantRepository)],
  ["plant care events", upserting(createIndexedDbPlantsGardenCareEventRepository)],
  ["plant care profiles", upserting(createIndexedDbPlantsGardenCareProfileRepository)],
  ["vegetable cultures", upserting(createIndexedDbPlantsGardenCultureRepository)],
  ["vegetable milestones", upserting(createIndexedDbPlantsGardenMilestoneRepository)],
  ["souvenirs", upserting((db) => createIndexedDbMemoriesGrowthStores(db).souvenirs)],
  ["goals", upserting((db) => createIndexedDbMemoriesGrowthStores(db).goals)],
  ["goal check-ins", upserting((db) => createIndexedDbMemoriesGrowthStores(db).goalCheckins)],
  ["achievements", upserting((db) => createIndexedDbMemoriesGrowthStores(db).achievements)],
];

let counter = 0;
const freshName = () => `muni-remote-rows-${Date.now()}-${counter++}`;

const ID = "44444444-4444-4444-8444-444444444444";
const edited: Row = {
  id: ID,
  title: "edited here",
  deletedAt: null,
  bookItemId: "55555555-5555-4555-8555-555555555555",
  movieItemId: "66666666-6666-4666-8666-666666666666",
};
const served: Row = { ...edited, title: "server" };

describe.each(STORES)("IndexedDB %s: server rows", (_name, create) => {
  it("resolves a server row in one transaction: a local write issued meanwhile lands after it", async () => {
    const db = await openMuniDb(freshName());
    const store = create(db);
    await create(db, false).write(served);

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
    const store = create(db);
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
    const store = create(db);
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
