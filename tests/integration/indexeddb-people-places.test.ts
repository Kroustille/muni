import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";

import { openMuniDb, type MuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbItemRepository } from "@/adapters/indexeddb/item-repository";
import { createIndexedDbPeoplePlacesStores } from "@/adapters/indexeddb/people-places-repositories";
import { createIndexedDbPendingWriteCounter } from "@/adapters/indexeddb/pending-write-counter";
import { createPeoplePlacesSyncEngine } from "@/application/sync/people-places-sync-engine";
import { inMemoryPeoplePlacesRemote } from "../helpers/in-memory-people-places-server";
import { DEVICE_A, DEVICE_B, buildPerson, buildPlace, stamp } from "../unit/people-places/fixtures";

/** 017: people and places on IndexedDB (version 12), against the sync service. */

let counter = 0;
const freshName = () => `muni-people-places-${Date.now()}-${counter++}`;

function device(db: MuniDb, remote: ReturnType<typeof inMemoryPeoplePlacesRemote>) {
  const stores = createIndexedDbPeoplePlacesStores(db);
  const engine = createPeoplePlacesSyncEngine({
    meta: createIndexedDbItemRepository(db).meta,
    remote,
    stores,
    pullLimit: 100,
    sleep: async () => undefined,
  });
  return { stores, engine };
}

describe("IndexedDB people-places stores (017)", () => {
  it("lists live rows, notifies and queues writes", async () => {
    const db = await openMuniDb(freshName());
    const { persons, places } = createIndexedDbPeoplePlacesStores(db);
    let notified = 0;
    persons.subscribe(() => notified++);
    const camille = buildPerson();
    await persons.upsert(camille);
    await persons.upsert(buildPerson({ deletedAt: "2026-12-13T09:00:00.000Z" }));
    await places.upsert(buildPlace(), { enqueue: false });

    expect((await persons.list()).map((row) => row.id)).toEqual([camille.id]);
    expect(await persons.list(true)).toHaveLength(2);
    expect(notified).toBe(2);
    expect(await createIndexedDbPendingWriteCounter(db).countPendingWrites()).toBe(2);
    db.close();
  });

  it("syncs two devices: a rename on one and a note on the other both survive", async () => {
    const remote = inMemoryPeoplePlacesRemote();
    const one = device(await openMuniDb(freshName()), remote);
    const two = device(await openMuniDb(freshName()), remote);
    const person = buildPerson({ fieldsUpdatedAt: { name: stamp(1000, DEVICE_A) } });
    await one.stores.persons.upsert(person);
    await one.engine.run();
    expect((await two.engine.run()).pulled).toBe(1);
    expect(await two.stores.persons.get(person.id)).toEqual(person);

    await one.stores.persons.upsert({
      ...person,
      name: "Camille D.",
      fieldsUpdatedAt: { ...person.fieldsUpdatedAt, name: stamp(2000, DEVICE_A) },
    });
    await two.stores.persons.upsert({
      ...person,
      note: "Ma sœur",
      fieldsUpdatedAt: { ...person.fieldsUpdatedAt, note: stamp(3000, DEVICE_B) },
    });
    await one.engine.run();
    await two.engine.run();
    await one.engine.run();
    for (const store of [one.stores.persons, two.stores.persons]) {
      expect(await store.get(person.id)).toMatchObject({ name: "Camille D.", note: "Ma sœur" });
      expect(await store.outbox()).toEqual([]);
    }
  });
});
