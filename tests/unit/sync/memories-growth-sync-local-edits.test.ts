import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";

import { openMuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbMemoriesGrowthStores } from "@/adapters/indexeddb/memories-growth-repositories";
import type {
  MemoriesGrowthPayload,
  MemoriesGrowthPullResult,
  MemoriesGrowthRemoteStore,
} from "@/application/ports/memories-growth-repositories";
import { createMemoriesGrowthSyncEngine } from "@/application/sync/memories-growth-sync-engine";
import { goalToWire, type Goal } from "@/domain/goal";
import { souvenirToWire, type Souvenir, type SouvenirWire } from "@/domain/souvenir";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { deferred, hlcStamp } from "../../helpers/memory-synced-store";
import { buildGoal, buildSouvenir } from "../memories-growth/fixtures";

/**
 * A souvenir or goal written while a sync request is in flight must survive the response: the
 * server answers with the row as it was sent (push) or as it was before (pull).
 */

let counter = 0;

async function setup(remote: MemoriesGrowthRemoteStore) {
  const db = await openMuniDb(`muni-mg-local-edits-${Date.now()}-${counter++}`);
  const stores = createIndexedDbMemoriesGrowthStores(db);
  const engine = createMemoriesGrowthSyncEngine({
    meta: new InMemoryItemRepository().meta,
    remote,
    stores,
    pullLimit: 50,
    sleep: async () => undefined,
  });
  return { db, stores, engine };
}

const EMPTY: MemoriesGrowthPayload = {
  souvenirs: [],
  goals: [],
  goalCheckins: [],
  achievements: [],
};
const page = (rows: Partial<MemoriesGrowthPayload> = {}): MemoriesGrowthPullResult => ({
  ...EMPTY,
  ...rows,
  cursor: "",
  hasMore: false,
});

const concert = buildSouvenir({ fieldsUpdatedAt: { title: hlcStamp(1000) } });
const withPlace: Souvenir = {
  ...concert,
  place: "Lyon",
  fieldsUpdatedAt: { ...concert.fieldsUpdatedAt, place: hlcStamp(2000) },
};
const reading = buildGoal({
  fieldsUpdatedAt: { title: hlcStamp(1000), targetCount: hlcStamp(1000) },
});
const moreBooks: Goal = {
  ...reading,
  targetCount: 5,
  fieldsUpdatedAt: { ...reading.fieldsUpdatedAt, targetCount: hlcStamp(2000) },
};

describe("memories-growth sync and local edits made during a request", () => {
  it("keeps a souvenir edited while its push was in flight, and queued to push again", async () => {
    const pushed = deferred<MemoriesGrowthPayload>();
    const onTheWire = deferred<void>();
    const sent: SouvenirWire[][] = [];
    const { db, stores, engine } = await setup({
      push: async (body) => {
        sent.push(body.souvenirs);
        if (sent.length > 1) return body;
        onTheWire.resolve();
        return pushed.promise;
      },
      pull: async () => page(),
    });
    await stores.souvenirs.upsert(concert);

    const run = engine.run();
    await onTheWire.promise;
    expect(sent[0]?.[0]?.place).toBeNull();
    await stores.souvenirs.upsert(withPlace);
    pushed.resolve({ ...EMPTY, souvenirs: [souvenirToWire(concert)] });
    await run;

    expect((await stores.souvenirs.get(concert.id))?.place).toBe("Lyon");
    expect(await stores.souvenirs.outbox()).toEqual([concert.id]);

    await engine.run();
    expect(sent[1]?.[0]?.place).toBe("Lyon");
    expect(await stores.souvenirs.outbox()).toEqual([]);
    db.close();
  });

  it("never lets a pull revert a goal changed while it was in flight", async () => {
    const pulled = deferred<MemoriesGrowthPullResult>();
    const onTheWire = deferred<void>();
    const { db, stores, engine } = await setup({
      push: async (body) => body,
      pull: () => {
        onTheWire.resolve();
        return pulled.promise;
      },
    });
    await stores.goals.upsert(reading, { enqueue: false });

    const run = engine.run();
    await onTheWire.promise;
    await stores.goals.upsert(moreBooks);
    pulled.resolve(page({ goals: [goalToWire(reading)] }));
    await run;

    expect((await stores.goals.get(reading.id))?.targetCount).toBe(5);
    expect(await stores.goals.outbox()).toEqual([reading.id]);
    db.close();
  });

  it("keeps a goal changed while an earlier row of the same pulled page is written", async () => {
    const other = buildGoal({
      id: "b2222222-2222-4333-8444-555555555555",
      title: "Courir 4 fois",
      fieldsUpdatedAt: { title: hlcStamp(1500) },
    });
    const { db, stores } = await setup({ push: async (body) => body, pull: async () => page() });
    await stores.goals.upsert(reading, { enqueue: false });
    // The person raises the target just as the first pulled goal is written.
    let edited: Promise<unknown> | undefined;
    const editOnFirstWrite = () => (edited ??= stores.goals.upsert(moreBooks));
    const goals: typeof stores.goals = {
      ...stores.goals,
      upsert: async (row, options) => {
        if (options?.enqueue === false) await editOnFirstWrite();
        return stores.goals.upsert(row, options);
      },
      resolveRemote: async (id, resolve) => {
        await editOnFirstWrite();
        return stores.goals.resolveRemote(id, resolve);
      },
    };
    const engine = createMemoriesGrowthSyncEngine({
      meta: new InMemoryItemRepository().meta,
      remote: {
        push: async (body) => body,
        pull: async () => page({ goals: [goalToWire(other), goalToWire(reading)] }),
      },
      stores: { ...stores, goals },
      pullLimit: 50,
      sleep: async () => undefined,
    });

    await engine.run();

    expect((await stores.goals.get(reading.id))?.targetCount).toBe(5);
    expect(await stores.goals.outbox()).toEqual([reading.id]);
    db.close();
  });
});
