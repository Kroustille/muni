import { describe, expect, it, vi } from "vitest";

import { openMuniDb, type MuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbItemRepository } from "@/adapters/indexeddb/item-repository";
import { createItemUseCases } from "@/application/items";
import { createSyncEngine } from "@/application/sync/engine";
import {
  holdsUnknownChanges,
  ITEM_TYPES,
  itemToWire,
  newItem,
  readStoredItem,
  STORED_ITEM_FIELDS,
  unknownItemEntries,
  updateItem,
  withStoredItemDefaults,
  type Item,
  type ItemType,
  type ItemWire,
  type StoredItemFields,
} from "@/domain/item";

/**
 * 025 release 1: a row a newer build wrote on this device may hold item keys (and their stamps)
 * this build does not know. This build reads it without them, edits it, keeps them on every write
 * and leaves the row queued for the newer build to push: nothing crashes, nothing is lost, the
 * server quarantines nothing. The newer build here is 025 (a shopping line's structured quantity)
 * and the older one is played with the known-field set of a build before 025 (`BEFORE_025`).
 */

const DEVICE = "device-a";
const STAMP_NEW = "2026-12-18T09:00:00.000Z_0000_device-new";
const T0 = Date.parse("2026-12-18T10:00:00.000Z");

let idCounter = 0;
const nextId = (): string => `00000000-0000-4000-8000-${String(++idCounter).padStart(12, "0")}`;

let dbCounter = 0;
const freshDb = (): Promise<MuniDb> =>
  openMuniDb(`muni-stored-tolerance-${Date.now()}-${dbCounter++}`);

/** What each type needs to be valid. */
const REQUIRED: Partial<Record<ItemType, Partial<Item>>> = {
  music_track: { artist: "Air" },
  idea: { notes: "Un jardin sur le toit" },
};

function makeItem(type: ItemType, extra: Partial<Item> = {}): Item {
  return {
    ...newItem({
      id: nextId(),
      type,
      title: `Ligne ${idCounter}`,
      createdAt: "2026-12-01T08:00:00.000Z",
      ...REQUIRED[type],
    } as Parameters<typeof newItem>[0]),
    ...extra,
  };
}

/** A shopping line as 025 stores it: keys and stamps a build before 025 does not know. */
function newerShoppingRow(): Item {
  const item = makeItem("shopping", {
    quantity: "2,5 kg",
    fieldsUpdatedAt: { title: STAMP_NEW, quantity: STAMP_NEW },
  });
  return {
    ...item,
    quantityHundredths: 250,
    quantityUnit: "kg",
    fieldsUpdatedAt: {
      ...item.fieldsUpdatedAt,
      quantityHundredths: STAMP_NEW,
      quantityUnit: STAMP_NEW,
    },
  } as Item;
}

const UNKNOWN = { quantityHundredths: 250, quantityUnit: "kg", quantityNote: null };
const UNKNOWN_STAMPS = { quantityHundredths: STAMP_NEW, quantityUnit: STAMP_NEW };

/** The known-field set of a build that predates `keys`. */
function narrower(...keys: string[]): StoredItemFields {
  const without = (set: ReadonlySet<string>) =>
    new Set([...set].filter((key) => !keys.includes(key)));
  return { keys: without(STORED_ITEM_FIELDS.keys), stamps: without(STORED_ITEM_FIELDS.stamps) };
}

/** A build before 025: it knows nothing of a shopping line's structured quantity. */
const BEFORE_025 = narrower("quantityHundredths", "quantityUnit", "quantityNote");

async function storeRaw(db: MuniDb, row: Item, { queued = false } = {}): Promise<void> {
  await db.put("items", row);
  if (queued) await db.put("outbox", { id: row.id });
}

function setup(db: MuniDb, known?: StoredItemFields) {
  const repository = createIndexedDbItemRepository(db, known);
  const useCases = createItemUseCases({
    repository,
    idGenerator: { newId: nextId },
    now: () => T0,
  });
  return { repository, useCases };
}

function remoteEchoing() {
  return {
    push: vi.fn(async (rows: ItemWire[]) =>
      rows.map((row) => ({ ...row, server_updated_at: "2026-12-18T10:00:01.000Z" })),
    ),
    pull: vi.fn(async () => ({ items: [], cursor: "" })),
  };
}

function engineFor(
  setupResult: ReturnType<typeof setup>,
  remote: ReturnType<typeof remoteEchoing>,
) {
  return createSyncEngine({
    repository: setupResult.repository,
    remote: remote as never,
    items: setupResult.useCases,
    pullLimit: 50,
    now: () => T0,
    sleep: async () => undefined,
  });
}

describe("readStoredItem and unknownItemEntries", () => {
  it("reads a stored row without the keys and stamps this build does not know", () => {
    const row = newerShoppingRow();
    const read = readStoredItem(row, BEFORE_025);

    // Without the values (this build's stored-row defaults stand in for the older build's).
    expect(read).toMatchObject({ quantityHundredths: null, quantityUnit: null });
    expect(read.fieldsUpdatedAt).toEqual({ title: STAMP_NEW, quantity: STAMP_NEW });
    expect(read.quantity).toBe("2,5 kg");
    expect(unknownItemEntries(row, BEFORE_025)).toEqual({ keys: UNKNOWN, stamps: UNKNOWN_STAMPS });
    // This build knows them: nothing is unknown.
    expect(readStoredItem(row)).toEqual(row);
    expect(unknownItemEntries(row)).toEqual({ keys: {}, stamps: {} });
  });

  it("counts an unknown key as a change when it is stamped or not null", () => {
    expect(holdsUnknownChanges({ keys: { quantityUnit: "kg" }, stamps: {} })).toBe(true);
    expect(holdsUnknownChanges({ keys: { quantityUnit: null }, stamps: UNKNOWN_STAMPS })).toBe(
      true,
    );
    // A newer build's unstamped default, or a stamp whose key is gone, holds nothing to send.
    expect(holdsUnknownChanges({ keys: { quantityUnit: null }, stamps: {} })).toBe(false);
    expect(holdsUnknownChanges({ keys: {}, stamps: UNKNOWN_STAMPS })).toBe(false);
  });

  it("lets updateItem edit the row it read", () => {
    // A key the strict schema does not know fails, as 025's keys do on a build before 025.
    const row = { ...newerShoppingRow(), aisle: "Frais" } as Item;
    expect(() => updateItem(row, { checked: true })).toThrow();

    const updated = updateItem(readStoredItem(row), { checked: true });
    expect(updated.checked).toBe(true);
  });

  it.each(ITEM_TYPES)("leaves a %s row without unknown keys as it was", (type) => {
    const row = makeItem(type, { fieldsUpdatedAt: { title: STAMP_NEW, read: STAMP_NEW } });
    expect(readStoredItem(row)).toEqual(row);
    expect(unknownItemEntries(row)).toEqual({ keys: {}, stamps: {} });
  });

  it("still gives a row stored before 017 and 024 their defaults", () => {
    const legacy = makeItem("idea") as Partial<Item>;
    delete legacy.projectId;
    delete legacy.projectRank;
    delete legacy.realizedOn;
    delete legacy.links;
    expect(readStoredItem(legacy as Item)).toEqual(withStoredItemDefaults(legacy as Item));
    expect(unknownItemEntries(legacy as Item)).toEqual({ keys: {}, stamps: {} });
  });
});

describe("IndexedDB item repository with a row a newer build wrote", () => {
  it("reads it without the unknown keys and stamps (get, query)", async () => {
    const db = await freshDb();
    const { repository } = setup(db, BEFORE_025);
    const row = newerShoppingRow();
    await storeRaw(db, row);

    const got = await repository.get(row.id);
    expect(got).toEqual(readStoredItem(row, BEFORE_025));
    expect(await repository.query({ type: "shopping" })).toEqual([readStoredItem(row, BEFORE_025)]);
    expect(await repository.query()).toEqual([readStoredItem(row, BEFORE_025)]);
  });

  it("edits it with the use cases and keeps the unknown keys and stamps", async () => {
    const db = await freshDb();
    const { useCases } = setup(db, BEFORE_025);
    const row = newerShoppingRow();
    await storeRaw(db, row);

    const updated = await useCases.updateItem(row.id, { checked: true });
    expect(updated.checked).toBe(true);

    const stored = (await db.get("items", row.id)) as Item & Record<string, unknown>;
    expect(stored).toMatchObject({ ...UNKNOWN, checked: true, quantity: "2,5 kg" });
    expect(stored.fieldsUpdatedAt).toMatchObject(UNKNOWN_STAMPS);
    expect(stored.fieldsUpdatedAt.checked).toBeDefined();
  });

  it("keeps the unknown keys and stamps through put", async () => {
    const db = await freshDb();
    const { repository } = setup(db, BEFORE_025);
    const row = newerShoppingRow();
    await storeRaw(db, row);

    const read = (await repository.get(row.id))!;
    await repository.put({ ...read, title: "Pommes" }, { enqueue: true });

    expect(await db.get("items", row.id)).toEqual({ ...row, title: "Pommes" });
    expect(await repository.outbox()).toEqual([row.id]);
  });

  it("keeps the unknown keys and stamps through resolveRemote", async () => {
    const db = await freshDb();
    const { repository, useCases } = setup(db, BEFORE_025);
    const row = newerShoppingRow();
    await storeRaw(db, row);

    const server = {
      ...itemToWire(readStoredItem(row, BEFORE_025), "2026-12-18T10:00:01.000Z"),
      title: "Pommes bio",
      fields_updated_at: { title: "2026-12-18T09:30:00.000Z_0000_device-b", quantity: STAMP_NEW },
    };
    await useCases.applyRemote([server]);

    const stored = (await db.get("items", row.id)) as Item & Record<string, unknown>;
    expect(stored).toMatchObject({ ...UNKNOWN, title: "Pommes bio" });
    expect(stored.fieldsUpdatedAt).toMatchObject(UNKNOWN_STAMPS);
    expect((await repository.get(row.id))?.title).toBe("Pommes bio");
  });

  it("keeps a queued row queued when a server row arrives that holds every known field", async () => {
    const db = await freshDb();
    const { repository, useCases } = setup(db, BEFORE_025);
    const row = newerShoppingRow();
    await storeRaw(db, row, { queued: true });

    await useCases.applyRemote([
      itemToWire(readStoredItem(row, BEFORE_025), "2026-12-18T10:00:01.000Z"),
    ]);

    expect(await repository.outbox()).toEqual([row.id]);
    expect(await db.get("items", row.id)).toEqual(row);
  });

  it.each(ITEM_TYPES)("stores a %s row without unknown keys exactly as given", async (type) => {
    const db = await freshDb();
    const { repository } = setup(db);
    const item = makeItem(type, { fieldsUpdatedAt: { title: STAMP_NEW } });
    await repository.put(item, { enqueue: true });
    await repository.put({ ...item, title: "Autre" }, { enqueue: true });

    expect(await db.get("items", item.id)).toEqual({ ...item, title: "Autre" });
    expect(await repository.get(item.id)).toEqual({ ...item, title: "Autre" });
  });
});

describe("items push with a row a newer build wrote", () => {
  it("leaves the row queued, unpushed and not quarantined, and pushes the others", async () => {
    const db = await freshDb();
    const tab = setup(db, BEFORE_025);
    await tab.repository.meta.set("deviceId", DEVICE);
    const newer = newerShoppingRow();
    const plain = makeItem("shopping", { fieldsUpdatedAt: { title: STAMP_NEW } });
    await storeRaw(db, newer, { queued: true });
    await storeRaw(db, plain, { queued: true });
    const remote = remoteEchoing();

    const result = await engineFor(tab, remote).run();

    expect(result.quarantined).toEqual([]);
    expect(remote.push).toHaveBeenCalledTimes(1);
    expect(remote.push.mock.calls[0]![0].map((wire: ItemWire) => wire.id)).toEqual([plain.id]);
    expect(await tab.repository.outbox()).toEqual([newer.id]);
    expect(await db.get("items", newer.id)).toEqual(newer);
  });

  it("pushes a row whose unknown keys are only a newer build's unstamped defaults", async () => {
    const db = await freshDb();
    const tab = setup(db, BEFORE_025);
    await tab.repository.meta.set("deviceId", DEVICE);
    const item = makeItem("book", { fieldsUpdatedAt: { title: STAMP_NEW } });
    const row = { ...item, quantityHundredths: null, quantityUnit: null } as Item;
    await storeRaw(db, row, { queued: true });
    const remote = remoteEchoing();

    expect((await engineFor(tab, remote).run()).quarantined).toEqual([]);
    expect(remote.push.mock.calls[0]![0]).toEqual([itemToWire(item)]);
    expect(await tab.repository.outbox()).toEqual([]);
    expect(await db.get("items", row.id)).toEqual(row);
  });

  it("is pushed whole by a build that knows the keys", async () => {
    const db = await freshDb();
    const older = setup(db, narrower("realizedOn"));
    const current = setup(db);
    await current.repository.meta.set("deviceId", DEVICE);
    const idea = makeItem("idea", {
      status: "realized",
      realizedOn: "2026-12-17",
      fieldsUpdatedAt: { title: STAMP_NEW, status: STAMP_NEW, realizedOn: STAMP_NEW },
    });
    await storeRaw(db, idea, { queued: true });

    const olderRemote = remoteEchoing();
    expect((await engineFor(older, olderRemote).run()).quarantined).toEqual([]);
    expect(olderRemote.push).not.toHaveBeenCalled();
    expect(await older.repository.outbox()).toEqual([idea.id]);

    const currentRemote = remoteEchoing();
    expect((await engineFor(current, currentRemote).run()).quarantined).toEqual([]);
    const [pushed] = currentRemote.push.mock.calls[0]![0] as ItemWire[];
    expect(pushed).toMatchObject({ id: idea.id, realized_on: "2026-12-17" });
    expect(pushed!.fields_updated_at).toMatchObject({ realized_on: STAMP_NEW });
    expect(await current.repository.outbox()).toEqual([]);
  });
});
