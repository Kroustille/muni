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
import type { Item } from "@/domain/item";
import { makeItem } from "../helpers/item-repository.contract";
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

  it("tells nobody when the row comes back as it is stored", async () => {
    const db = await openMuniDb(freshName());
    const store = create(db);
    let notified = 0;
    store.subscribe(() => notified++);
    await store.write(edited);
    // As the store reads it: some fill in the fields these rows lack.
    const stored = (await store.get(ID))!;
    await store.resolveRemote(ID, () => ({ row: structuredClone(stored), queued: true }));
    notified = 0;

    await store.resolveRemote(ID, () => ({ row: structuredClone(stored), queued: true }));
    expect(notified).toBe(0);
    expect(await store.outbox()).toEqual([ID]);

    // Leaving the outbox is a change.
    await store.resolveRemote(ID, () => ({ row: structuredClone(stored), queued: false }));
    expect(notified).toBe(1);
    expect(await store.outbox()).toEqual([]);
    await store.resolveRemote(ID, () => ({ row: structuredClone(stored), queued: false }));
    expect(notified).toBe(1);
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

describe("IndexedDB list items: a full pull again", () => {
  const received = (overrides: Partial<Item> = {}): Item => ({
    ...makeItem({ type: "book", id: ID, title: "Dune", tags: ["sf", "relire"] }),
    fieldsUpdatedAt: { title: "1766300000000-0-device-b", tags: "1766300000000-1-device-b" },
    ...overrides,
  });

  async function receive(stored: Item, next: Item) {
    const db = await openMuniDb(freshName());
    await db.put("items", stored);
    const store = createIndexedDbItemRepository(db);
    let notified = 0;
    store.subscribe(() => notified++);
    await store.resolveRemote(ID, () => ({ row: next, queued: false }));
    const row = await db.get("items", ID);
    db.close();
    return { notified, row };
  }

  it("leaves a row an older build stored without the later fields, which read the same", async () => {
    const {
      notOwned: _notOwned,
      finishDateUnknown: _unknown,
      projectId: _project,
      quantityUnit: _unit,
      ...old
    } = received();
    expect(await receive(old as Item, received())).toEqual({
      notified: 0,
      row: old,
    });
  });

  it("writes what such an old row lacked, a page 0 included", async () => {
    const { pagesRead: _pages, notOwned: _notOwned, ...old } = received();
    for (const change of [{ pagesRead: 0 }, { notOwned: true }]) {
      const next = received(change);
      expect(await receive(old as Item, next)).toMatchObject({ notified: 1, row: next });
    }
  });

  it.each([
    ["a value", { title: "Dune, tome 1" }],
    ["a flag", { notOwned: true }],
    ["an entry of a list", { tags: ["sf"] }],
    ["the order of a list", { tags: ["relire", "sf"] }],
    ["a cleared value", { tags: null }],
    [
      "a stamp alone",
      { fieldsUpdatedAt: { ...received().fieldsUpdatedAt, title: "1766300000001-0-device-c" } },
    ],
    [
      "a new stamp",
      { fieldsUpdatedAt: { ...received().fieldsUpdatedAt, notes: "1766300000001-0-device-c" } },
    ],
  ] as [string, Partial<Item>][])("writes and tells %s that changed", async (_name, change) => {
    const next = received(change);
    expect(await receive(received(), next)).toEqual({ notified: 1, row: next });
  });
});
