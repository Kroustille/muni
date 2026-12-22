import "fake-indexeddb/auto";
import { openDB } from "idb";
import { describe, expect, it, vi } from "vitest";

import { openMuniDb, type MuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbItemRepository } from "@/adapters/indexeddb/item-repository";
import { createIndexedDbPendingWriteCounter } from "@/adapters/indexeddb/pending-write-counter";
import { createIndexedDbReadingDayStore } from "@/adapters/indexeddb/reading-days-repository";
import type { ReadingDayChange } from "@/application/ports/reading-days-repositories";
import {
  declineDay,
  recordDay,
  removeDay,
  setDayPage,
} from "@/application/reading-days/reading-day-changes";
import { createReadingDaysSyncEngine } from "@/application/reading-days/sync-engine";
import { STORED_ITEM_FIELDS, type StoredItemFields } from "@/domain/item";
import type { ReadingDay } from "@/domain/reading-day";
import { inMemoryReadingDaysRemote } from "../helpers/in-memory-reading-days-server";
import {
  BOOK_ID,
  DEVICE_ONE,
  DEVICE_TWO,
  OTHER_BOOK_ID,
  buildBook,
  buildReadingDay,
  removedReadingDay,
  stampAt,
} from "../unit/reading-days/fixtures";

/** 026 T2612: the reading days on IndexedDB, and the item written with its day (plan D3). */

let counter = 0;
const freshName = () => `muni-reading-days-${Date.now()}-${counter++}`;
const freshDb = () => openMuniDb(freshName());

const NEW_STORES = ["readingDayOutbox", "readingDays"];
const DAY = "2026-12-16";
const STAMP = stampAt("2026-12-16T20:00:00.000Z");
const LATER = stampAt("2026-12-16T21:00:00.000Z");

/** Stores rows as they are, through the store itself. */
const storing = (row: ReadingDay): ReadingDayChange => ({ id: row.id, apply: () => row });

async function seeded(rows: ReadingDay[]) {
  const db = await freshDb();
  const store = createIndexedDbReadingDayStore(db);
  await store.write(rows.map(storing));
  await db.clear("readingDayOutbox");
  return { db, store };
}

const days = (rows: ReadingDay[]) => rows.map((row) => row.readOn).sort();

describe("IndexedDB version 14 (026)", () => {
  it("upgrading from 13 keeps every store and its rows, and adds the two new ones", async () => {
    const latest = await freshDb();
    const names = [...latest.objectStoreNames];
    latest.close();
    expect(names).toEqual(expect.arrayContaining(NEW_STORES));
    const before = names.filter((name) => !NEW_STORES.includes(name));

    const name = freshName();
    const previous = await openDB(name, 13, {
      upgrade(db) {
        for (const store of before) {
          if (store === "meta" || store === "memoriesPrefs") db.createObjectStore(store);
          else db.createObjectStore(store, { keyPath: "id" });
        }
      },
    });
    const book = buildBook({ pagesRead: 212 });
    await previous.put("items", book);
    await previous.put("outbox", { id: book.id });
    await previous.put("meta", "device-1", "deviceId");
    previous.close();

    const db = await openMuniDb(name);
    expect(db.version).toBe(14);
    expect([...db.objectStoreNames].sort()).toEqual([...before, ...NEW_STORES].sort());
    const { store } = db.transaction("readingDays");
    expect([...store.indexNames].sort()).toEqual(["bookId", "readOn"]);
    expect(await db.get("items", book.id)).toEqual(book);
    expect(await db.getAllKeys("outbox")).toEqual([book.id]);
    expect(await db.get("meta", "deviceId")).toBe("device-1");
    db.close();
  });
});

describe("IndexedDB reading-day store (026)", () => {
  it("lists by range, both bounds included, without the removed days", async () => {
    const { db, store } = await seeded([
      await buildReadingDay({ readOn: "2026-12-13" }),
      await buildReadingDay({ readOn: "2026-12-14" }),
      await buildReadingDay({ readOn: "2026-12-16", bookId: OTHER_BOOK_ID }),
      await removedReadingDay({ readOn: "2026-12-15" }),
      await buildReadingDay({ readOn: "2026-12-20" }),
      await buildReadingDay({ readOn: "2026-12-21" }),
    ]);
    const week = { startDate: "2026-12-14", endDate: "2026-12-20" };

    expect(days(await store.list(week))).toEqual(["2026-12-14", "2026-12-16", "2026-12-20"]);
    expect(days(await store.list(week, { includeDeleted: true }))).toHaveLength(4);
    expect(await store.list()).toHaveLength(5);
    expect(await store.list(undefined, { includeDeleted: true })).toHaveLength(6);
    expect(await store.list({ startDate: "2026-12-20", endDate: "2026-12-14" })).toEqual([]);
    db.close();
  });

  it("reads a range and a book through the indexes, never the whole store", async () => {
    const { db } = await seeded([await buildReadingDay()]);
    const indexes: string[] = [];
    const spied = new Proxy(db, {
      get(target, key) {
        if (key === "getAll") throw new Error("the whole store was read");
        if (key === "getAllFromIndex") {
          return (...args: Parameters<MuniDb["getAllFromIndex"]>) => {
            indexes.push(String(args[1]));
            return target.getAllFromIndex(...args);
          };
        }
        const value = Reflect.get(target, key) as unknown;
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const store = createIndexedDbReadingDayStore(spied);
    expect(await store.list({ startDate: DAY, endDate: DAY })).toHaveLength(1);
    expect(await store.listByBook(BOOK_ID)).toHaveLength(1);
    expect(indexes).toEqual(["readOn", "bookId"]);
    db.close();
  });

  it("lists one book's days", async () => {
    const { db, store } = await seeded([
      await buildReadingDay({ readOn: "2026-12-14" }),
      await removedReadingDay({ readOn: "2026-12-15" }),
      await buildReadingDay({ readOn: "2026-12-16", bookId: OTHER_BOOK_ID }),
    ]);
    expect(days(await store.listByBook(BOOK_ID))).toEqual(["2026-12-14"]);
    expect(await store.listByBook(BOOK_ID, { includeDeleted: true })).toHaveLength(2);
    db.close();
  });

  it("writes several changes at once: each sees the previous one, one notification", async () => {
    const db = await freshDb();
    const store = createIndexedDbReadingDayStore(db);
    const listener = vi.fn();
    store.subscribe(listener);

    const today = await recordDay({ bookId: BOOK_ID, readOn: DAY, stamp: STAMP });
    await store.write([
      today,
      await setDayPage({ bookId: BOOK_ID, readOn: DAY, stamp: LATER, page: 212 }),
      await recordDay({ bookId: OTHER_BOOK_ID, readOn: DAY, stamp: STAMP }),
    ]);

    expect(await store.get(today.id)).toMatchObject({
      page: 212,
      deletedAt: null,
      createdAt: "2026-12-16T20:00:00.000Z",
      fieldsUpdatedAt: { page: LATER, deletedAt: LATER },
    });
    expect(await store.outbox()).toHaveLength(2);
    expect(listener).toHaveBeenCalledTimes(1);
    db.close();
  });

  it("queues and tells nothing when nothing changed", async () => {
    const { db, store } = await seeded([await buildReadingDay()]);
    const listener = vi.fn();
    store.subscribe(listener);

    // Recorded again under the same stamp, a removal declined because the day is live, nothing.
    await store.write([
      await recordDay({ bookId: BOOK_ID, readOn: DAY, stamp: STAMP }),
      await declineDay({ bookId: BOOK_ID, readOn: DAY, stamp: LATER }),
    ]);
    await store.write([]);

    expect(await store.outbox()).toEqual([]);
    expect(listener).not.toHaveBeenCalled();
    db.close();
  });

  it("writes no change when one of them fails", async () => {
    const db = await freshDb();
    const store = createIndexedDbReadingDayStore(db);
    const listener = vi.fn();
    store.subscribe(listener);
    const failing: ReadingDayChange = {
      id: "00000000-0000-4000-8000-0000000000ff",
      apply: () => {
        throw new Error("no");
      },
    };

    await expect(
      store.write([await recordDay({ bookId: BOOK_ID, readOn: DAY, stamp: STAMP }), failing]),
    ).rejects.toThrow("no");

    expect(await store.list(undefined, { includeDeleted: true })).toEqual([]);
    expect(await store.outbox()).toEqual([]);
    expect(listener).not.toHaveBeenCalled();
    db.close();
  });

  it("stores a server row with its outbox entry (OUTBOX_OF pair), and stops telling a listener that left", async () => {
    const { db, store } = await seeded([await buildReadingDay()]);
    const [row] = await store.list();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    await store.resolveRemote(row!.id, (local) => ({ row: { ...local!, page: 3 }, queued: true }));
    expect((await store.get(row!.id))?.page).toBe(3);
    expect(await store.outbox()).toEqual([row!.id]);
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    await store.resolveRemote(row!.id, (local) => ({ row: local!, queued: false }));
    expect(await store.outbox()).toEqual([]);
    expect(listener).toHaveBeenCalledTimes(1);
    db.close();
  });

  it("counts the waiting days among the writes not sent yet (sign-out)", async () => {
    const db = await freshDb();
    const pending = createIndexedDbPendingWriteCounter(db);
    expect(await pending.countPendingWrites()).toBe(0);
    await createIndexedDbReadingDayStore(db).write([
      await recordDay({ bookId: BOOK_ID, readOn: DAY, stamp: STAMP }),
    ]);
    expect(await pending.countPendingWrites()).toBe(1);
    db.close();
  });
});

describe("ItemRepository.put with reading days (026 D3)", () => {
  async function setup() {
    const db = await freshDb();
    const items = createIndexedDbItemRepository(db);
    const store = createIndexedDbReadingDayStore(db);
    const itemListener = vi.fn();
    const dayListener = vi.fn();
    items.subscribe(itemListener);
    store.subscribe(dayListener);
    return { db, items, store, itemListener, dayListener };
  }
  const reading = () =>
    recordDay({
      bookId: BOOK_ID,
      readOn: DAY,
      stamp: STAMP,
      page: 212,
    }) as Promise<ReadingDayChange>;

  it("writes the item, the day and both outbox entries, and wakes both stores' readers", async () => {
    const { db, items, store, itemListener, dayListener } = await setup();
    const book = buildBook({ status: "reading", pagesRead: 212 });
    const change = await reading();

    await items.put(book, { enqueue: true, readingDays: [change] });

    expect(await items.get(book.id)).toEqual(book);
    expect(await items.outbox()).toEqual([book.id]);
    expect(await store.get(change.id)).toMatchObject({ readOn: DAY, page: 212, deletedAt: null });
    expect(await store.outbox()).toEqual([change.id]);
    expect(itemListener).toHaveBeenCalledTimes(1);
    expect(dayListener).toHaveBeenCalledTimes(1);
    db.close();
  });

  it("reaches readers of another store object on the same connection, not on another database", async () => {
    const { db, items } = await setup();
    const same = vi.fn();
    const elsewhere = vi.fn();
    createIndexedDbReadingDayStore(db).subscribe(same);
    const otherDb = await freshDb();
    createIndexedDbReadingDayStore(otherDb).subscribe(elsewhere);

    await items.put(buildBook(), { enqueue: true, readingDays: [await reading()] });

    expect(same).toHaveBeenCalledTimes(1);
    expect(elsewhere).not.toHaveBeenCalled();
    db.close();
    otherDb.close();
  });

  it("writes nothing when the day fails", async () => {
    const { db, items, store, itemListener, dayListener } = await setup();
    const before = buildBook({ pagesRead: 10 });
    await items.put(before, { enqueue: false });
    itemListener.mockClear();
    const failing: ReadingDayChange = {
      id: (await reading()).id,
      apply: () => {
        throw new Error("no day");
      },
    };

    await expect(
      items.put({ ...before, pagesRead: 212 }, { enqueue: true, readingDays: [failing] }),
    ).rejects.toThrow("no day");
    // A row IndexedDB cannot store, after a day it could.
    const uncloneable = {
      id: "00000000-0000-4000-8000-0000000000ee",
      apply: () => ({ id: "00000000-0000-4000-8000-0000000000ee", page: () => 1 }) as never,
    };
    await expect(
      items.put(
        { ...before, pagesRead: 212 },
        { enqueue: true, readingDays: [await reading(), uncloneable] },
      ),
    ).rejects.toThrow();

    expect(await items.get(before.id)).toEqual(before);
    expect(await items.outbox()).toEqual([]);
    expect(await store.list(undefined, { includeDeleted: true })).toEqual([]);
    expect(await store.outbox()).toEqual([]);
    expect(itemListener).not.toHaveBeenCalled();
    expect(dayListener).not.toHaveBeenCalled();
    db.close();
  });

  it("writes no day when the item fails", async () => {
    const { db, items, store, dayListener } = await setup();
    const bad = { ...buildBook(), title: () => "not cloneable" } as never;

    await expect(
      items.put(bad, { enqueue: true, readingDays: [await reading()] }),
    ).rejects.toThrow();

    expect(await items.query({ includeDeleted: true })).toEqual([]);
    expect(await store.list(undefined, { includeDeleted: true })).toEqual([]);
    expect(await store.outbox()).toEqual([]);
    expect(dayListener).not.toHaveBeenCalled();
    db.close();
  });

  it("queues the day alone with `enqueue: false`, and stays silent for a day that says nothing new", async () => {
    const { db, items, store, dayListener } = await setup();
    const change = await reading();
    await items.put(buildBook(), { enqueue: false, readingDays: [change] });
    expect(await items.outbox()).toEqual([]);
    expect(await store.outbox()).toEqual([change.id]);
    expect(dayListener).toHaveBeenCalledTimes(1);

    await items.put(buildBook({ pagesRead: 212 }), { enqueue: true, readingDays: [change] });
    await items.put(buildBook({ pagesRead: 213 }), { enqueue: true, readingDays: [] });
    await items.put(buildBook({ pagesRead: 214 }), { enqueue: true });
    expect(dayListener).toHaveBeenCalledTimes(1);
    expect((await items.get(BOOK_ID))?.pagesRead).toBe(214);
    db.close();
  });

  it("keeps what a newer build wrote on the item (025 carry-over)", async () => {
    const { db, items: newer, store } = await setup();
    const without = (set: ReadonlySet<string>, key: string) =>
      new Set([...set].filter((entry) => entry !== key));
    const OLDER: StoredItemFields = {
      keys: without(STORED_ITEM_FIELDS.keys, "pageCount"),
      stamps: without(STORED_ITEM_FIELDS.stamps, "pageCount"),
    };
    const older = createIndexedDbItemRepository(db, OLDER);
    const book = buildBook({ pageCount: 640, fieldsUpdatedAt: { pageCount: STAMP } });
    await newer.put(book, { enqueue: false });

    const read = (await older.get(book.id))!;
    await older.put({ ...read, pagesRead: 212 }, { enqueue: true, readingDays: [await reading()] });

    expect(await newer.get(book.id)).toEqual({ ...book, pagesRead: 212 });
    expect(await store.list()).toHaveLength(1);
    db.close();
  });

  it("waits for a sync answer on the same day, and builds on what it stored", async () => {
    const { db, items, store } = await setup();
    const removed = await removeDay({ bookId: BOOK_ID, readOn: DAY, stamp: STAMP });
    await store.write([removed]);
    const later = await recordDay({ bookId: BOOK_ID, readOn: DAY, stamp: LATER, page: 220 });

    await Promise.all([
      store.resolveRemote(removed.id, (local) => ({
        row: { ...local!, createdAt: "2026-12-16T06:00:00.000Z" },
        queued: false,
      })),
      items.put(buildBook({ pagesRead: 220 }), { enqueue: true, readingDays: [later] }),
    ]);

    expect(await store.get(removed.id)).toMatchObject({
      createdAt: "2026-12-16T06:00:00.000Z",
      page: 220,
      deletedAt: null,
    });
    expect(await store.outbox()).toEqual([removed.id]);
    db.close();
  });
});

describe("two devices on IndexedDB, through the sync engine (026)", () => {
  async function device(remote: ReturnType<typeof inMemoryReadingDaysRemote>, id: string) {
    const db = await freshDb();
    const items = createIndexedDbItemRepository(db);
    const days = createIndexedDbReadingDayStore(db);
    const engine = createReadingDaysSyncEngine({
      meta: items.meta,
      remote,
      days,
      idGenerator: { newId: () => id },
      pullLimit: 500,
      now: () => Date.parse("2026-12-16T21:30:00.000Z"),
      sleep: async () => undefined,
    });
    return { db, items, days, engine };
  }

  it("converge on one row, nothing left to send", async () => {
    const remote = inMemoryReadingDaysRemote({ now: () => new Date("2026-12-16T21:30:00.000Z") });
    const one = await device(remote, DEVICE_ONE);
    const two = await device(remote, DEVICE_TWO);

    // The phone changes the page, the iPad taps « J'ai lu aujourd'hui », both offline.
    await one.items.put(buildBook({ pagesRead: 212 }), {
      enqueue: true,
      readingDays: [await recordDay({ bookId: BOOK_ID, readOn: DAY, stamp: STAMP, page: 212 })],
    });
    await two.days.write([
      await recordDay({
        bookId: BOOK_ID,
        readOn: DAY,
        stamp: stampAt("2026-12-16T21:00:00.000Z", DEVICE_TWO),
      }),
    ]);
    await one.engine.run();
    await two.engine.run();
    await one.engine.run();

    const [onOne, onTwo] = [await one.days.list(), await two.days.list()];
    expect(onOne).toHaveLength(1);
    expect(onOne[0]).toMatchObject({ page: 212, createdAt: "2026-12-16T20:00:00.000Z" });
    expect(onTwo).toEqual(onOne);
    expect(remote.repository.days.size).toBe(1);
    expect([await one.days.outbox(), await two.days.outbox()]).toEqual([[], []]);
    // The item's own outbox belongs to another group.
    expect(await one.items.outbox()).toEqual([BOOK_ID]);
    one.db.close();
    two.db.close();
  });
});
