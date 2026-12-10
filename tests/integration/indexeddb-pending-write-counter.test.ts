import { describe, expect, it } from "vitest";

import { openMuniDb, type MuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbItemRepository } from "@/adapters/indexeddb/item-repository";
import {
  createIndexedDbPendingWriteCounter,
  isOutboxStore,
} from "@/adapters/indexeddb/pending-write-counter";
import { makeItem } from "../helpers/item-repository.contract";

let counter = 0;
const freshDb = (): Promise<MuniDb> => openMuniDb(`muni-pending-${(counter += 1)}`);

/** Every store a sync engine reads its pending writes from: "outbox", "quoteOutbox"… */
const outboxStoresOf = (db: MuniDb): string[] =>
  [...db.objectStoreNames].filter((name) => /outbox/i.test(name));

describe("IndexedDB pending write counter", () => {
  it("counts nothing on a fresh device", async () => {
    const counter = createIndexedDbPendingWriteCounter(await freshDb());
    expect(await counter.countPendingWrites()).toBe(0);
  });

  it("counts the local writes waiting in the outboxes, not the synced rows", async () => {
    const db = await freshDb();
    const items = createIndexedDbItemRepository(db);
    await items.put(makeItem({ title: "Synchronisé" }), { enqueue: false });
    await items.put(makeItem({ title: "En attente" }), { enqueue: true });
    await db.put("souvenirOutbox", { id: "souvenir-en-attente" });

    const counter = createIndexedDbPendingWriteCounter(db);
    expect(await counter.countPendingWrites()).toBe(2);

    await items.clearOutbox(await items.outbox());
    expect(await counter.countPendingWrites()).toBe(1);
  });

  it("covers every outbox store of the schema", async () => {
    const db = await freshDb();
    const outboxes = outboxStoresOf(db);
    expect(outboxes.length).toBeGreaterThan(20);
    for (const name of outboxes) expect(isOutboxStore(name), name).toBe(true);

    const tx = db.transaction(outboxes as never[], "readwrite");
    await Promise.all(
      outboxes.map((name) => tx.objectStore(name as never).put({ id: `pending-${name}` } as never)),
    );
    await tx.done;

    expect(await createIndexedDbPendingWriteCounter(db).countPendingWrites()).toBe(outboxes.length);
  });

  it("leaves the synced and device-only stores out", () => {
    for (const name of [
      "items",
      "meta",
      "souvenirs",
      "memoriesPrefs",
      "activity_suggestion_snapshot",
    ])
      expect(isOutboxStore(name), name).toBe(false);
  });
});
