import { beforeEach, describe, expect, it, vi } from "vitest";

import { createItemUseCases } from "@/application/items";
import { statusChangePatch } from "@/application/lists/list-view";
import type { ReadingDaySyncStore } from "@/application/ports/reading-days-repositories";
import { removeDay } from "@/application/reading-days/reading-day-changes";
import { createReadingHistory } from "@/application/reading-days/reading-history";
import type { Item } from "@/domain/item";
import {
  holdsUnsyncedReadingDay,
  mergeReadingDay,
  readingDayToWire,
  wireToReadingDay,
  type ReadingDay,
} from "@/domain/reading-day";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import {
  BOOK_ID,
  DATE_ONLY_STAMP,
  DEVICE_ONE,
  DEVICE_TWO,
  OTHER_BOOK_ID,
  PARIS,
  bookCases,
  buildBook,
  legacyReadingActivityDays,
  memoryReadingDayStore,
  removedReadingDay,
  stampAt,
  type MemoryReadingDayStore,
} from "./fixtures";

const OPENED = "2026-12-16T08:00:00.000Z";
const cases = Object.values(bookCases());

/** One device holding `books`, and what its history does. */
async function device(books: readonly Item[] = [], at = OPENED, deviceId = DEVICE_ONE) {
  const days = memoryReadingDayStore();
  const repository = new InMemoryItemRepository(days);
  await repository.meta.set("deviceId", deviceId);
  let clock = Date.parse(at);
  const now = () => clock;
  const put = (book: Item) => repository.put(book, { enqueue: false });
  for (const book of books) await put(book);
  const query = vi.spyOn(repository, "query");
  const write = vi.spyOn(days, "write");
  const open = () => createReadingHistory({ items: repository, days, meta: repository.meta, now });
  return {
    days,
    repository,
    meta: repository.meta,
    put,
    query,
    write,
    open,
    history: open(),
    items: createItemUseCases({
      repository,
      idGenerator: { newId: () => deviceId },
      now,
      recordsReadingDays: true,
    }),
    setNow: (iso: string) => {
      clock = Date.parse(iso);
    },
    /** [bookId, day, insightsOnly] of the live rows, by day. */
    kept: async () =>
      (await days.list())
        .map((row) => [row.bookId, row.readOn, row.insightsOnly] as const)
        .sort((a, b) => (`${a[1]}${a[0]}` < `${b[1]}${b[0]}` ? -1 : 1)),
  };
}

const snapshotOf = (days: MemoryReadingDayStore) => structuredClone([...days.rows.values()]);
const byId = (rows: ReadingDay[]) => [...rows].sort((a, b) => (a.id < b.id ? -1 : 1));

/** What a pull of `rows` leaves on the device. */
async function pull(store: ReadingDaySyncStore, rows: ReadingDay[]): Promise<void> {
  for (const row of rows) {
    const wire = readingDayToWire(row);
    await store.resolveRemote(row.id, (local) => {
      if (local === undefined) return { row, queued: false };
      const mine = readingDayToWire(local);
      return {
        row: wireToReadingDay(mergeReadingDay(mine, wire)),
        queued: holdsUnsyncedReadingDay(mine, wire),
      };
    });
  }
}

const startedReading = (day: string, id = BOOK_ID) =>
  buildBook({
    id,
    status: "reading",
    fieldsUpdatedAt: { status: stampAt(`${day}T18:00:00.000Z`) },
  });
const paused = (day: string, id = BOOK_ID) =>
  ({ ...startedReading(day, id), status: "paused" }) as Item;
const withPage = (day: string, page: number, deviceId = DEVICE_ONE) =>
  buildBook({
    status: "reading",
    pagesRead: page,
    fieldsUpdatedAt: { pagesRead: stampAt(`${day}T18:00:00.000Z`, deviceId) },
  });

let ctx: Awaited<ReturnType<typeof device>>;
beforeEach(async () => {
  ctx = await device(cases);
});

describe("prepare", () => {
  it("writes the date and the status evidence once", async () => {
    await ctx.history.prepare();
    expect(await ctx.meta.get("readingDaysFirstOpen")).toBe(OPENED);
    const snapshot = await ctx.meta.get("readingDaysSnapshot");
    expect(snapshot).toContainEqual({
      bookId: bookCases().paused!.id,
      readOn: "2026-05-01",
      stamp: stampAt("2026-05-01T08:00:00.000Z"),
      page: null,
      insightsOnly: true,
    });
    // A deleted book's days come back with it.
    expect(snapshot!.map(({ bookId }) => bookId)).toContain(bookCases().deleted!.id);
    expect(ctx.query).toHaveBeenCalledTimes(1);
    expect(ctx.days.rows.size).toBe(0);
  });

  it("changes nothing the next times, on this opening or a later one", async () => {
    await ctx.history.prepare();
    const snapshot = await ctx.meta.get("readingDaysSnapshot");
    await ctx.put(startedReading("2026-12-16", OTHER_BOOK_ID));
    ctx.setNow("2026-12-20T08:00:00.000Z");
    await ctx.history.prepare();
    await ctx.open().prepare();
    expect(await ctx.meta.get("readingDaysFirstOpen")).toBe(OPENED);
    expect(await ctx.meta.get("readingDaysSnapshot")).toEqual(snapshot);
    expect(ctx.query).toHaveBeenCalledTimes(1);
  });

  it("never rejects, and the next pass does it", async () => {
    ctx.query.mockRejectedValueOnce(new Error("disk"));
    await expect(ctx.history.prepare()).resolves.toBeUndefined();
    expect(await ctx.meta.get("readingDaysFirstOpen")).toBeUndefined();
    await ctx.history.keep();
    expect(await ctx.meta.get("readingDaysFirstOpen")).toBe(OPENED);
  });
});

describe("keep", () => {
  it("keeps the page evidence at once, of deleted books too", async () => {
    await ctx.history.prepare();
    await ctx.history.keep();
    const books = bookCases();
    expect((await ctx.kept()).map(([bookId, day]) => [bookId, day])).toEqual([
      [books.isoStamps!.id, "2026-03-15"],
      [books.readingWithPage!.id, "2026-05-10"],
      [books.deleted!.id, "2026-05-10"],
    ]);
    expect((await ctx.meta.get("readingDaysSnapshot"))!.length).toBeGreaterThan(0);
  });

  it("keeps the status evidence once the start date is known, then drops the snapshot", async () => {
    await ctx.history.prepare();
    await ctx.history.keep();
    // The engine stores the server's answer: no item and no day changes.
    await ctx.meta.set("readingDaysStart", OPENED);
    await ctx.history.keep();
    const books = bookCases();
    const kept = await ctx.kept();
    expect(kept).toContainEqual([books.reading!.id, "2026-05-01", false]);
    expect(kept).toContainEqual([books.paused!.id, "2026-05-01", true]);
    expect(kept).toContainEqual([books.isoStamps!.id, DATE_ONLY_STAMP, false]);
    expect(await ctx.meta.get("readingDaysSnapshot")).toEqual([]);
  });

  it("keeps what a book told at the first opening, whatever changed since", async () => {
    ctx = await device([startedReading("2026-12-01")]);
    await ctx.history.prepare();
    ctx.setNow("2026-12-16T08:01:00.000Z");
    await ctx.items.updateItem(BOOK_ID, { status: "paused" });
    await ctx.meta.set("readingDaysStart", OPENED);
    await ctx.history.keep();
    expect(await ctx.kept()).toEqual([[BOOK_ID, "2026-12-01", false]]);
  });

  it("does not take a status change 026 made elsewhere, on a device opened a week later", async () => {
    const late = await device(
      [paused("2026-12-18"), startedReading("2026-12-10", OTHER_BOOK_ID)],
      "2026-12-23T08:00:00.000Z",
      DEVICE_TWO,
    );
    await late.history.prepare();
    await late.meta.set("readingDaysStart", OPENED);
    await late.history.keep();
    expect(await late.kept()).toEqual([[OTHER_BOOK_ID, "2026-12-10", false]]);
    expect(await late.history.insightDays()).toEqual(new Set(["2026-12-10"]));
  });

  it("keeps what the pulled books still tell, on a new device", async () => {
    ctx = await device();
    await ctx.history.prepare();
    await ctx.history.keep();
    expect(ctx.days.rows.size).toBe(0);
    for (const book of [withPage("2026-12-12", 80), paused("2026-12-03", OTHER_BOOK_ID)]) {
      await ctx.put(book);
    }
    await ctx.meta.set("readingDaysStart", OPENED);
    await ctx.history.keep();
    expect(await ctx.kept()).toEqual([
      [OTHER_BOOK_ID, "2026-12-03", true],
      [BOOK_ID, "2026-12-12", false],
    ]);
  });

  describe("a page changed by an older build (FR-022)", () => {
    beforeEach(async () => {
      ctx = await device([withPage("2026-12-10", 50)]);
      await ctx.history.prepare();
      await ctx.meta.set("readingDaysStart", OPENED);
      await ctx.history.keep();
      ctx.setNow("2026-12-18T20:00:00.000Z");
    });

    it("gives its day after the pull, and the day it replaces stays", async () => {
      await ctx.put(withPage("2026-12-18", 90, DEVICE_TWO));
      await ctx.history.keep();
      expect((await ctx.days.list()).map(({ readOn, page }) => [readOn, page])).toEqual([
        ["2026-12-10", 50],
        ["2026-12-18", 90],
      ]);
    });

    it("gives nothing when the day was removed later", async () => {
      const removed = await removedReadingDay({
        readOn: "2026-12-18",
        fieldsUpdatedAt: { deletedAt: stampAt("2026-12-18T19:00:00.000Z") },
      });
      await pull(ctx.days, [removed]);
      await ctx.put(withPage("2026-12-18", 90, DEVICE_TWO));
      await ctx.history.keep();
      expect((await ctx.days.list()).map(({ readOn }) => readOn)).toEqual(["2026-12-10"]);
    });
  });

  it("records nothing for the « Annuler » of a status change", async () => {
    ctx = await device([withPage("2026-12-10", 50)]);
    await ctx.history.prepare();
    await ctx.meta.set("readingDaysStart", OPENED);
    await ctx.history.keep();
    ctx.setNow("2026-12-18T20:00:00.000Z");
    const { patch, undo } = statusChangePatch(withPage("2026-12-10", 50), "read", "2026-12-18");
    await ctx.items.updateItem(BOOK_ID, patch);
    await ctx.items.updateItem(BOOK_ID, undo, { reading: { kind: "undo" } });
    await ctx.history.keep();
    expect((await ctx.kept()).map(([, day]) => day)).toEqual(["2026-12-10"]);
  });

  it("writes nothing more the second time, nor at the next opening", async () => {
    await ctx.history.prepare();
    await ctx.meta.set("readingDaysStart", OPENED);
    await ctx.history.keep();
    const rows = snapshotOf(ctx.days);
    ctx.write.mockClear();
    ctx.query.mockClear();
    await ctx.history.keep();
    expect(ctx.query).not.toHaveBeenCalled();
    await ctx.put(buildBook({ status: "to_read" }));
    await ctx.history.keep();
    await ctx.open().keep();
    expect(ctx.write).not.toHaveBeenCalled();
    expect(snapshotOf(ctx.days)).toEqual(rows);
  });

  it("gives the same rows on two devices, and nothing to send back", async () => {
    const other = await device(cases, "2026-12-17T08:00:00.000Z", DEVICE_TWO);
    for (const each of [ctx, other]) {
      await each.history.prepare();
      await each.meta.set("readingDaysStart", OPENED);
      await each.history.keep();
    }
    expect(byId(snapshotOf(other.days))).toEqual(byId(snapshotOf(ctx.days)));
    await pull(other.days, snapshotOf(ctx.days));
    expect(await other.days.outbox()).toEqual([]);
    await other.history.keep();
    expect(await other.days.outbox()).toEqual([]);
  });

  it("never brings back a day removed since it was kept", async () => {
    await ctx.history.prepare();
    await ctx.meta.set("readingDaysStart", OPENED);
    await ctx.history.keep();
    const bookId = bookCases().reading!.id;
    const stamp = stampAt(OPENED);
    await ctx.days.write([await removeDay({ bookId, readOn: "2026-05-01", stamp })]);
    await ctx.open().keep();
    expect(await ctx.days.listByBook(bookId)).toEqual([]);
  });

  it("joins a pass in progress", async () => {
    await ctx.history.prepare();
    ctx.query.mockClear();
    await Promise.all([ctx.history.keep(), ctx.history.keep(), ctx.history.keep()]);
    expect(ctx.query).toHaveBeenCalledTimes(1);
  });

  it("sees a book that changes while a pass runs, at the next one", async () => {
    ctx = await device([]);
    await ctx.history.prepare();
    ctx.query.mockImplementationOnce(async () => {
      await ctx.put(withPage("2026-12-12", 80));
      return [];
    });
    await ctx.history.keep();
    expect(ctx.days.rows.size).toBe(0);
    await ctx.history.keep();
    expect(ctx.days.rows.size).toBe(1);
  });

  it("never rejects: a failed pass keeps the snapshot and is tried again", async () => {
    await ctx.history.prepare();
    await ctx.meta.set("readingDaysStart", OPENED);
    const snapshot = await ctx.meta.get("readingDaysSnapshot");
    ctx.write.mockRejectedValueOnce(new Error("quota"));
    await expect(ctx.history.keep()).resolves.toBeUndefined();
    expect(await ctx.meta.get("readingDaysSnapshot")).toEqual(snapshot);
    expect(ctx.days.rows.size).toBe(0);
    await ctx.history.keep();
    expect(ctx.days.rows.size).toBeGreaterThan(0);
    expect(await ctx.meta.get("readingDaysSnapshot")).toEqual([]);
  });

  it("leaves a day after today for later, page or status", async () => {
    ctx = await device([withPage("2026-12-17", 80), startedReading("2026-12-17", OTHER_BOOK_ID)]);
    await ctx.history.prepare();
    // The server's clock is ahead of this device's.
    await ctx.meta.set("readingDaysStart", "2026-12-18T08:00:00.000Z");
    await ctx.history.keep();
    expect(ctx.days.rows.size).toBe(0);
    expect(await ctx.history.insightDays()).toEqual(new Set());
    expect(await ctx.meta.get("readingDaysSnapshot")).toHaveLength(1);
    // Nothing changes but the day.
    ctx.setNow("2026-12-16T23:30:00.000Z");
    await ctx.history.keep();
    expect((await ctx.kept()).map(([, day]) => day)).toEqual(["2026-12-17", "2026-12-17"]);
    expect(await ctx.meta.get("readingDaysSnapshot")).toEqual([]);
  });
});

describe("insightDays (SC-004)", () => {
  const legacy = legacyReadingActivityDays(cases, PARIS);

  it("equals the old rule right after prepare, before any sync", async () => {
    await ctx.history.prepare();
    expect(await ctx.history.insightDays()).toEqual(legacy);
  });

  it("still does once kept, with and without the start date", async () => {
    await ctx.history.prepare();
    await ctx.history.keep();
    expect(await ctx.history.insightDays()).toEqual(legacy);
    await ctx.meta.set("readingDaysStart", OPENED);
    expect(await ctx.history.insightDays()).toEqual(legacy);
    await ctx.history.keep();
    expect(await ctx.history.insightDays()).toEqual(legacy);
  });

  it("keeps the days of the past when the book changes offline, and adds none for a status", async () => {
    ctx = await device([startedReading("2026-12-01")]);
    await ctx.history.prepare();
    await ctx.items.updateItem(BOOK_ID, { status: "paused" });
    expect(await ctx.history.insightDays()).toEqual(new Set(["2026-12-01"]));
    await ctx.items.updateItem(BOOK_ID, { pagesRead: 12 });
    expect(await ctx.history.insightDays()).toEqual(new Set(["2026-12-01", "2026-12-16"]));
  });

  it("leaves out removed days, whether they were kept or not", async () => {
    ctx = await device([startedReading("2026-12-01")]);
    await ctx.history.prepare();
    const stamp = stampAt(OPENED);
    await ctx.days.write([await removeDay({ bookId: BOOK_ID, readOn: "2026-12-01", stamp })]);
    expect(await ctx.history.insightDays()).toEqual(new Set());
  });

  it("leaves out the days of a deleted book until it is restored", async () => {
    ctx = await device([startedReading("2026-12-01")]);
    await ctx.history.prepare();
    await ctx.items.updateItem(BOOK_ID, { pagesRead: 12 });
    await ctx.items.deleteItem(BOOK_ID);
    expect(await ctx.history.insightDays()).toEqual(new Set());
    await ctx.items.restoreItem(BOOK_ID);
    expect(await ctx.history.insightDays()).toEqual(new Set(["2026-12-01", "2026-12-16"]));
  });

  it("follows a finish day that changes", async () => {
    ctx = await device([buildBook({ status: "read", finishedOn: "2026-12-05" })]);
    await ctx.history.prepare();
    expect(await ctx.history.insightDays()).toEqual(new Set(["2026-12-05"]));
    await ctx.items.updateItem(BOOK_ID, { finishedOn: "2026-12-07" });
    expect(await ctx.history.insightDays()).toEqual(new Set(["2026-12-07"]));
  });
});
