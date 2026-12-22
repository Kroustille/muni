import { beforeEach, describe, expect, it, vi } from "vitest";

import { createItemUseCases, type ItemWriteOptions } from "@/application/items";
import { keepDay, removeDay } from "@/application/reading-days/reading-day-changes";
import { pageEvidence } from "@/application/reading-days/reading-evidence";
import { statusChangePatch } from "@/application/lists/list-view";
import { compareHlc, parseHlc } from "@/domain/clock";
import type { Item, ItemPatch } from "@/domain/item";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import {
  AFTER_MIDNIGHT,
  BEFORE_MIDNIGHT,
  BOOK_ID,
  DAY_AFTER_MIDNIGHT,
  DAY_BEFORE_MIDNIGHT,
  DEVICE_ONE,
  buildBook,
  memoryReadingDayStore,
  stampAt,
} from "./fixtures";

const NOW = "2026-12-16T20:00:00.000Z";
const TODAY = "2026-12-16";

function setup(options: { recordsReadingDays?: boolean } = { recordsReadingDays: true }) {
  const days = memoryReadingDayStore();
  const repository = new InMemoryItemRepository(days);
  const put = vi.spyOn(repository, "put");
  let clock = Date.parse(NOW);
  let ids = 0;
  const items = createItemUseCases({
    repository,
    idGenerator: { newId: () => `00000000-0000-4000-9000-${String(++ids).padStart(12, "0")}` },
    now: () => clock,
    ...options,
  });
  return {
    days,
    repository,
    items,
    put,
    setNow: (iso: string) => {
      clock = Date.parse(iso);
    },
    advance: (ms: number) => {
      clock += ms;
    },
    seed: async (book: Item) => {
      await repository.put(book, { enqueue: false });
      put.mockClear();
      return book;
    },
    patch: (patch: ItemPatch, write?: ItemWriteOptions) => items.updateItem(BOOK_ID, patch, write),
    live: async () =>
      (await days.listByBook(BOOK_ID)).map(({ readOn, page }) => [readOn, page] as const),
    /** What `keep()` does with the page of the stored book. */
    evidencePass: async () => {
      const evidence = pageEvidence((await repository.get(BOOK_ID))!);
      if (evidence !== null) await days.write([await keepDay(evidence)]);
    },
  };
}

let ctx: ReturnType<typeof setup>;

beforeEach(async () => {
  ctx = setup();
  await ctx.repository.meta.set("deviceId", DEVICE_ONE);
});

const reading = (overrides: Partial<Item> = {}) => buildBook({ status: "reading", ...overrides });

describe("a new page records its day (FR-003)", () => {
  it("records the day with the page and the patch's own stamp, in the item's write", async () => {
    await ctx.seed(reading());
    const updated = await ctx.patch({ pagesRead: 212 });

    expect(ctx.put).toHaveBeenCalledTimes(1);
    const [row] = await ctx.days.listByBook(BOOK_ID);
    expect(row).toMatchObject({ readOn: TODAY, page: 212, insightsOnly: false, deletedAt: null });
    const stamp = updated.fieldsUpdatedAt.pagesRead;
    expect(row!.fieldsUpdatedAt).toEqual({ page: stamp, deletedAt: stamp });
    expect(await ctx.repository.outbox()).toEqual([BOOK_ID]);
    expect(ctx.days.queued.size).toBe(1);
  });

  it.each([
    ["down", 300, 120],
    ["back to 0", 300, 0],
  ])("records a page changed %s", async (_name, before, after) => {
    await ctx.seed(reading({ pagesRead: before }));
    await ctx.patch({ pagesRead: after });
    expect(await ctx.live()).toEqual([[TODAY, after]]);
  });

  it("makes one day of ten changes, holding the last page", async () => {
    await ctx.seed(reading());
    for (let page = 1; page <= 10; page += 1) {
      await ctx.patch({ pagesRead: page });
      ctx.advance(200);
    }
    expect(ctx.days.rows.size).toBe(1);
    expect(await ctx.live()).toEqual([[TODAY, 10]]);
  });

  it("uses the Paris day, on both sides of midnight", async () => {
    await ctx.seed(reading());
    ctx.setNow(BEFORE_MIDNIGHT);
    await ctx.patch({ pagesRead: 10 });
    ctx.setNow(AFTER_MIDNIGHT);
    await ctx.patch({ pagesRead: 11 });
    expect(await ctx.live()).toEqual([
      [DAY_BEFORE_MIDNIGHT, 10],
      [DAY_AFTER_MIDNIGHT, 11],
    ]);
  });

  it("names the same row as the evidence of the book it wrote", async () => {
    await ctx.seed(reading());
    await ctx.patch({ pagesRead: 212 });
    const before = structuredClone([...ctx.days.rows.values()]);
    await ctx.evidencePass();
    expect([...ctx.days.rows.values()]).toEqual(before);
  });

  it("brings back a day removed earlier: it is a new gesture", async () => {
    await ctx.seed(reading());
    await ctx.patch({ pagesRead: 212 });
    ctx.advance(1000);
    const stamp = stampAt("2026-12-16T20:00:01.000Z");
    await ctx.days.write([await removeDay({ bookId: BOOK_ID, readOn: TODAY, stamp })]);
    expect(await ctx.live()).toEqual([]);
    ctx.advance(1000);
    await ctx.patch({ pagesRead: 213 });
    expect(await ctx.live()).toEqual([[TODAY, 213]]);
  });
});

describe("what records nothing", () => {
  it.each<[string, Partial<Item>, ItemPatch]>([
    ["a page cleared", { pagesRead: null }, { pagesRead: null, status: "paused" }],
    ["0 over nothing", { pagesRead: null }, { pagesRead: 0 }],
    ["the same page", { pagesRead: 40 }, { pagesRead: 40, notes: "bien" }],
    ["another field", { pagesRead: 40 }, { rating: 4 }],
    ["a status alone", {}, { status: "paused" }],
  ])("%s", async (_name, before, patch) => {
    await ctx.seed(reading(before));
    await ctx.patch(patch);
    expect(ctx.days.rows.size).toBe(0);
    for (const [, options] of ctx.put.mock.calls) expect(options).toEqual({ enqueue: true });
  });

  it("another item type, whatever the options say", async () => {
    const movie = await ctx.items.createItem("movie", "Dune");
    await ctx.items.updateItem(
      movie.id,
      { status: "watched" },
      { reading: { kind: "mark", day: TODAY } },
    );
    expect(ctx.days.rows.size).toBe(0);
  });
});

describe("the stamp a write replaces", () => {
  const old = stampAt("2026-12-10T20:00:00.000Z");
  const withOldPage = () => reading({ pagesRead: 100, fieldsUpdatedAt: { pagesRead: old } });

  it("is kept first, with its page, when the page changes", async () => {
    await ctx.seed(withOldPage());
    await ctx.patch({ pagesRead: 120 });
    expect(await ctx.live()).toEqual([
      ["2026-12-10", 100],
      [TODAY, 120],
    ]);
    const kept = (await ctx.days.listByBook(BOOK_ID)).find((row) => row.readOn === "2026-12-10");
    expect(kept!.fieldsUpdatedAt.page).toBe(old);
  });

  it("is kept when a status change clears the page, and today is not recorded", async () => {
    await ctx.seed(withOldPage());
    await ctx.patch(statusChangePatch(withOldPage(), "read", TODAY).patch);
    expect(await ctx.live()).toEqual([["2026-12-10", 100]]);
  });

  it("does not bring back a day removed since", async () => {
    await ctx.seed(withOldPage());
    const stamp = stampAt("2026-12-11T08:00:00.000Z");
    await ctx.days.write([await removeDay({ bookId: BOOK_ID, readOn: "2026-12-10", stamp })]);
    await ctx.patch({ pagesRead: 120 });
    expect(await ctx.live()).toEqual([[TODAY, 120]]);
  });

  it("is left alone when the page is not written", async () => {
    await ctx.seed(withOldPage());
    await ctx.patch({ rating: 3 });
    expect(ctx.days.rows.size).toBe(0);
  });
});

describe("reading: undo (« Annuler » of a status change)", () => {
  const undone = async (book: Item) => {
    await ctx.seed(book);
    const { patch, undo } = statusChangePatch(book, "read", TODAY);
    await ctx.patch(patch);
    ctx.advance(3000);
    ctx.put.mockClear();
    return ctx.patch(undo, { reading: { kind: "undo" } });
  };

  it("puts the page back without a day, even after an evidence pass", async () => {
    const back = await undone(reading({ pagesRead: 100 }));
    expect(back).toMatchObject({ status: "reading", pagesRead: 100 });
    expect(ctx.put).toHaveBeenCalledTimes(1);
    expect(await ctx.live()).toEqual([]);
    await ctx.evidencePass();
    expect(await ctx.live()).toEqual([]);
    const [removed] = [...ctx.days.rows.values()];
    expect(
      compareHlc(removed!.fieldsUpdatedAt.deletedAt!, back.fieldsUpdatedAt.pagesRead!),
    ).toBeGreaterThan(0);
  });

  it("leaves a day already recorded as it is", async () => {
    await ctx.seed(reading());
    await ctx.patch({ pagesRead: 100 });
    ctx.advance(1000);
    await undone((await ctx.repository.get(BOOK_ID))!);
    await ctx.evidencePass();
    expect(await ctx.live()).toEqual([[TODAY, 100]]);
  });

  it("writes no day when no page comes back", async () => {
    await undone(reading());
    expect(ctx.days.rows.size).toBe(0);
  });
});

describe("reading: mark and unmark", () => {
  it("marks a day and starts the book in one write, with one stamp", async () => {
    await ctx.seed(buildBook({ status: "to_read" }));
    const updated = await ctx.patch(
      { status: "reading" },
      { reading: { kind: "mark", day: TODAY } },
    );
    expect(ctx.put).toHaveBeenCalledTimes(1);
    const [row] = await ctx.days.listByBook(BOOK_ID);
    expect(row).toMatchObject({ readOn: TODAY, page: null });
    expect(row!.fieldsUpdatedAt).toEqual({ deletedAt: updated.fieldsUpdatedAt.status });
    expect(await ctx.repository.meta.get("hlcState")).toBe(updated.fieldsUpdatedAt.status);
  });

  it("unmarks the day and restores the status in one write, with one stamp", async () => {
    await ctx.seed(buildBook({ status: "paused" }));
    await ctx.patch({ status: "reading" }, { reading: { kind: "mark", day: TODAY } });
    ctx.put.mockClear();
    const updated = await ctx.patch(
      { status: "paused" },
      { reading: { kind: "unmark", day: TODAY } },
    );
    expect(ctx.put).toHaveBeenCalledTimes(1);
    expect(await ctx.live()).toEqual([]);
    const [row] = [...ctx.days.rows.values()];
    expect(row!.fieldsUpdatedAt.deletedAt).toBe(updated.fieldsUpdatedAt.status);
    expect(await ctx.repository.meta.get("hlcState")).toBe(updated.fieldsUpdatedAt.status);
  });

  it("writes the day alone when the item does not change", async () => {
    const book = await ctx.seed(reading());
    const same = await ctx.patch(
      { status: "reading" },
      { reading: { kind: "mark", day: "2026-12-15" } },
    );
    expect(same).toEqual(book);
    expect(await ctx.live()).toEqual([["2026-12-15", null]]);
    expect(await ctx.repository.outbox()).toEqual([]);
    expect(ctx.put).toHaveBeenCalledTimes(1);
    await ctx.patch({}, { reading: { kind: "unmark", day: "2026-12-15" } });
    expect(await ctx.live()).toEqual([]);
    expect(await ctx.repository.outbox()).toEqual([]);
  });

  it("writes nothing for an undo that changes nothing", async () => {
    await ctx.seed(reading());
    await ctx.patch({ status: "reading" }, { reading: { kind: "undo" } });
    expect(ctx.put).not.toHaveBeenCalled();
  });
});

describe("createItem", () => {
  it("records the day of a book created with a page", async () => {
    const book = await ctx.items.createItem("book", "Dune", { status: "reading", pagesRead: 30 });
    const [row] = await ctx.days.listByBook(book.id);
    const stamp = book.fieldsUpdatedAt.pagesRead!;
    expect(row).toMatchObject({ readOn: TODAY, page: 30 });
    expect(row!.fieldsUpdatedAt).toEqual({ page: stamp, deletedAt: stamp });
    expect(ctx.put).toHaveBeenCalledTimes(1);
  });

  it.each([null, 0, undefined])("records nothing with the page %s", async (pagesRead) => {
    await ctx.items.createItem("book", "Dune", { status: "reading", pagesRead });
    expect(ctx.days.rows.size).toBe(0);
    expect(ctx.put.mock.calls[0]![1]).toEqual({ enqueue: true });
  });
});

describe("without recordsReadingDays", () => {
  it("put never receives readingDays, and writes and stamps are as before", async () => {
    ctx = setup({});
    await ctx.seed(
      reading({
        pagesRead: 5,
        fieldsUpdatedAt: { pagesRead: stampAt("2026-12-01T08:00:00.000Z") },
      }),
    );
    await ctx.patch({ pagesRead: 6 });
    await ctx.patch({ status: "paused" }, { reading: { kind: "mark", day: TODAY } });
    await ctx.patch({ pagesRead: 7 }, { reading: { kind: "undo" } });
    expect(parseHlc((await ctx.repository.meta.get("hlcState"))!).counter).toBe(2);
    const calls = ctx.put.mock.calls.length;
    await ctx.patch({}, { reading: { kind: "mark", day: TODAY } });
    expect(ctx.put).toHaveBeenCalledTimes(calls);
    await ctx.items.createItem("book", "Dune", { status: "reading", pagesRead: 30 });
    for (const [, options] of ctx.put.mock.calls) expect(options).toEqual({ enqueue: true });
    expect(ctx.days.rows.size).toBe(0);
  });
});
