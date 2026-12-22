import { beforeEach, describe, expect, it, vi } from "vitest";

import { createItemUseCases } from "@/application/items";
import {
  createReadingDayUseCases,
  ReadingDayError,
} from "@/application/reading-days/reading-day-use-cases";
import type { Item, ItemStatus } from "@/domain/item";
import type { ReadingDay } from "@/domain/reading-day";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import {
  AFTER_MIDNIGHT,
  BEFORE_MIDNIGHT,
  BOOK_ID,
  DAY_AFTER_MIDNIGHT,
  DAY_BEFORE_MIDNIGHT,
  DEVICE_ONE,
  OTHER_BOOK_ID,
  buildBook,
  buildReadingDay,
  insightsOnlyDay,
  memoryReadingDayStore,
  removedReadingDay,
  stampAt,
} from "./fixtures";

const NOW = "2026-12-16T21:30:00.000Z";
const TODAY = "2026-12-16";
const YESTERDAY = "2026-12-15";

async function setup(book: Partial<Item> = {}, rows: ReadingDay[] = []) {
  const days = memoryReadingDayStore(rows);
  const repository = new InMemoryItemRepository(days);
  const idGenerator = { newId: () => DEVICE_ONE };
  let clock = Date.parse(NOW);
  const now = () => clock;
  const items = createItemUseCases({ repository, idGenerator, now, recordsReadingDays: true });
  await repository.put(buildBook({ status: "reading", ...book }), { enqueue: false });
  const updateItem = vi.spyOn(items, "updateItem");
  const write = vi.spyOn(days, "write");
  const useCases = createReadingDayUseCases({
    items,
    days,
    meta: repository.meta,
    idGenerator,
    now,
  });
  return {
    days,
    repository,
    items,
    updateItem,
    write,
    useCases,
    setNow: (iso: string) => {
      clock = Date.parse(iso);
    },
    advance: (ms = 1000) => {
      clock += ms;
    },
    book: async () => (await repository.get(BOOK_ID))!,
    live: async () =>
      (await days.listByBook(BOOK_ID)).map(({ readOn, page }) => [readOn, page] as const),
  };
}

let ctx: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  ctx = await setup();
});

describe("today", () => {
  it("is the Paris day, whatever the device's zone", () => {
    ctx.setNow(BEFORE_MIDNIGHT);
    expect(ctx.useCases.today()).toBe(DAY_BEFORE_MIDNIGHT);
    ctx.setNow(AFTER_MIDNIGHT);
    expect(ctx.useCases.today()).toBe(DAY_AFTER_MIDNIGHT);
  });
});

describe("markDay", () => {
  it.each<[ItemStatus, ItemStatus, "to_read" | "paused" | null]>([
    ["reading", "reading", null],
    ["to_read", "reading", "to_read"],
    ["paused", "reading", "paused"],
    ["read", "read", null],
  ])("today on a book « %s » leaves it « %s »", async (status, after, previousStatus) => {
    ctx = await setup({
      status,
      ...(status === "read" ? { finishedOn: "2026-03-01" } : {}),
    });
    expect(await ctx.useCases.markDay(BOOK_ID)).toEqual({
      kind: "recorded",
      bookId: BOOK_ID,
      day: TODAY,
      previousStatus,
    });
    expect((await ctx.book()).status).toBe(after);
    expect(await ctx.live()).toEqual([[TODAY, null]]);
    // One write in all (FR-004).
    expect(ctx.updateItem).toHaveBeenCalledTimes(previousStatus === null ? 0 : 1);
    expect(ctx.write).toHaveBeenCalledTimes(1);
  });

  it.each<ItemStatus>(["to_read", "paused", "reading", "read"])(
    "a past day changes nothing on a book « %s »",
    async (status) => {
      ctx = await setup({ status, finishDateUnknown: status === "read" });
      const before = await ctx.book();
      expect(await ctx.useCases.markDay(BOOK_ID, YESTERDAY)).toMatchObject({
        kind: "recorded",
        day: YESTERDAY,
        previousStatus: null,
      });
      expect(await ctx.book()).toEqual(before);
      expect(await ctx.live()).toEqual([[YESTERDAY, null]]);
    },
  );

  it("writes nothing on a day already recorded, even for two taps at once", async () => {
    const [first, second] = await Promise.all([
      ctx.useCases.markDay(BOOK_ID),
      ctx.useCases.markDay(BOOK_ID),
    ]);
    expect(first.kind).toBe("recorded");
    expect(second).toEqual({ kind: "already_recorded", bookId: BOOK_ID, day: TODAY });
    expect(ctx.write).toHaveBeenCalledTimes(1);
  });

  it("does not start a paused book whose day is already recorded", async () => {
    ctx = await setup({ status: "paused" }, [await buildReadingDay({ readOn: TODAY })]);
    expect((await ctx.useCases.markDay(BOOK_ID)).kind).toBe("already_recorded");
    expect((await ctx.book()).status).toBe("paused");
  });

  it("counts the finish day as recorded (D10)", async () => {
    ctx = await setup({ status: "read", finishedOn: YESTERDAY });
    expect((await ctx.useCases.markDay(BOOK_ID, YESTERDAY)).kind).toBe("already_recorded");
    expect(ctx.days.rows.size).toBe(0);
  });

  it("makes a day only /books/insights knew a reading day", async () => {
    ctx = await setup({}, [await insightsOnlyDay({ readOn: YESTERDAY })]);
    expect((await ctx.useCases.markDay(BOOK_ID, YESTERDAY)).kind).toBe("recorded");
    expect((await ctx.useCases.listForBook(BOOK_ID)).map(({ day }) => day)).toEqual([YESTERDAY]);
  });

  it("records a removed day again", async () => {
    ctx = await setup({}, [await removedReadingDay({ readOn: TODAY })]);
    expect((await ctx.useCases.markDay(BOOK_ID)).kind).toBe("recorded");
    expect(await ctx.live()).toEqual([[TODAY, null]]);
  });

  it("refuses a future day, a day that does not exist, and a book that is gone", async () => {
    const refused = async (task: Promise<unknown>) =>
      task.then(
        () => null,
        (error: unknown) => (error instanceof ReadingDayError ? error.code : error),
      );
    expect(await refused(ctx.useCases.markDay(BOOK_ID, "2026-12-17"))).toBe("future_day");
    expect(await refused(ctx.useCases.markDay(BOOK_ID, "2026-02-30"))).toBe("invalid_day");
    expect(await refused(ctx.useCases.markDay(OTHER_BOOK_ID))).toBe("book_not_found");
    await ctx.items.deleteItem(BOOK_ID);
    expect(await refused(ctx.useCases.markDay(BOOK_ID))).toBe("book_not_found");
    expect(await refused(ctx.useCases.setTodayPage(BOOK_ID, "12"))).toBe("book_not_found");
    const movie = await ctx.items.createItem("movie", "Dune");
    expect(await refused(ctx.useCases.markDay(movie.id))).toBe("book_not_found");
    expect(ctx.days.rows.size).toBe(0);
    // A refusal does not hold back the next gesture.
    await ctx.items.restoreItem(BOOK_ID);
    expect((await ctx.useCases.markDay(BOOK_ID)).kind).toBe("recorded");
  });
});

describe("undoMark", () => {
  it.each<ItemStatus>(["to_read", "paused"])(
    "removes the day and puts « %s » back in one write",
    async (status) => {
      ctx = await setup({ status }, [await buildReadingDay({ readOn: YESTERDAY })]);
      const result = await ctx.useCases.markDay(BOOK_ID);
      ctx.advance();
      ctx.updateItem.mockClear();
      ctx.write.mockClear();
      await ctx.useCases.undoMark(result);
      expect((await ctx.book()).status).toBe(status);
      expect(await ctx.live()).toEqual([[YESTERDAY, null]]);
      expect(ctx.updateItem).toHaveBeenCalledTimes(1);
      expect(ctx.write).toHaveBeenCalledTimes(1);
    },
  );

  it("removes a past day alone", async () => {
    const before = await ctx.book();
    await ctx.useCases.undoMark(await ctx.useCases.markDay(BOOK_ID, YESTERDAY));
    expect(await ctx.live()).toEqual([]);
    expect(await ctx.book()).toEqual(before);
  });

  it("does nothing after « already recorded »", async () => {
    await ctx.useCases.markDay(BOOK_ID);
    await ctx.useCases.undoMark(await ctx.useCases.markDay(BOOK_ID));
    expect(await ctx.live()).toEqual([[TODAY, null]]);
  });

  it("keeps a status chosen since the mark", async () => {
    ctx = await setup({ status: "to_read" });
    const result = await ctx.useCases.markDay(BOOK_ID);
    await ctx.items.updateItem(BOOK_ID, { status: "read", finishedOn: TODAY });
    await ctx.useCases.undoMark(result);
    expect((await ctx.book()).status).toBe("read");
    expect(await ctx.live()).toEqual([]);
  });

  it("does not leave a page on a book back to « À lire »", async () => {
    ctx = await setup({ status: "to_read" });
    const result = await ctx.useCases.markDay(BOOK_ID);
    await ctx.useCases.setTodayPage(BOOK_ID, "12");
    await ctx.useCases.undoMark(result);
    expect(await ctx.book()).toMatchObject({ status: "to_read", pagesRead: null });
    expect(await ctx.live()).toEqual([]);
  });

  it("removes the day of a book deleted since, which stays deleted", async () => {
    ctx = await setup({ status: "to_read" });
    const result = await ctx.useCases.markDay(BOOK_ID);
    await ctx.items.deleteItem(BOOK_ID);
    await ctx.useCases.undoMark(result);
    expect(await ctx.live()).toEqual([]);
    expect((await ctx.book()).deletedAt).not.toBeNull();
  });
});

describe("setTodayPage (« Où en es-tu ? »)", () => {
  it.each<ItemStatus>(["reading", "paused"])(
    "saves the book's page and the day's on a book « %s »",
    async (status) => {
      ctx = await setup({ status, pageCount: 640 }, [await buildReadingDay({ readOn: TODAY })]);
      expect(await ctx.useCases.setTodayPage(BOOK_ID, " 212 ")).toBeNull();
      expect(await ctx.book()).toMatchObject({ status, pagesRead: 212 });
      expect(await ctx.live()).toEqual([[TODAY, 212]]);
      expect(ctx.write).toHaveBeenCalledTimes(1);
    },
  );

  it("sets the day's page alone on a finished book, its finish day included", async () => {
    ctx = await setup({ status: "read", finishedOn: TODAY, pageCount: 640 });
    const before = await ctx.book();
    expect(await ctx.useCases.setTodayPage(BOOK_ID, "640")).toBeNull();
    expect(await ctx.book()).toEqual(before);
    expect(await ctx.live()).toEqual([[TODAY, 640]]);
  });

  it("sets the day's page when it is already the book's", async () => {
    ctx = await setup({ pagesRead: 212 });
    await ctx.useCases.markDay(BOOK_ID);
    const before = await ctx.book();
    expect(await ctx.useCases.setTodayPage(BOOK_ID, "212")).toBeNull();
    expect(await ctx.live()).toEqual([[TODAY, 212]]);
    expect(await ctx.book()).toEqual(before);
  });

  it("writes nothing when the day already has the page", async () => {
    await ctx.useCases.setTodayPage(BOOK_ID, "212");
    ctx.write.mockClear();
    expect(await ctx.useCases.setTodayPage(BOOK_ID, "212")).toBeNull();
    expect(ctx.write).not.toHaveBeenCalled();
  });

  it.each([
    ["abc", "invalid"],
    ["-3", "invalid"],
    ["2.5", "invalid"],
    ["641", "tooHigh"],
  ])("refuses « %s » (%s) and writes nothing", async (text, refusal) => {
    ctx = await setup({ pageCount: 640 });
    expect(await ctx.useCases.setTodayPage(BOOK_ID, text)).toBe(refusal);
    expect((await ctx.book()).pagesRead).toBeNull();
    expect(ctx.write).not.toHaveBeenCalled();
  });

  it("takes any page when the count is unknown", async () => {
    expect(await ctx.useCases.setTodayPage(BOOK_ID, "9000")).toBeNull();
    expect((await ctx.book()).pagesRead).toBe(9000);
  });

  it("clears the day's page alone when empty", async () => {
    await ctx.useCases.setTodayPage(BOOK_ID, "212");
    expect(await ctx.useCases.setTodayPage(BOOK_ID, "  ")).toBeNull();
    expect(await ctx.live()).toEqual([[TODAY, null]]);
    expect((await ctx.book()).pagesRead).toBe(212);
  });

  it("records no day when empty on a day without a page", async () => {
    ctx = await setup({ status: "read", finishedOn: TODAY });
    expect(await ctx.useCases.setTodayPage(BOOK_ID, "")).toBeNull();
    expect(ctx.write).not.toHaveBeenCalled();
  });
});

describe("removeDay and restoreDay", () => {
  it("never touch the book, and bring the page back", async () => {
    await ctx.items.updateItem(BOOK_ID, { pagesRead: 212 });
    const before = await ctx.book();
    ctx.advance();
    await ctx.useCases.removeDay(BOOK_ID, TODAY);
    expect(await ctx.live()).toEqual([]);
    expect(await ctx.book()).toEqual(before);
    ctx.advance();
    await ctx.useCases.restoreDay(BOOK_ID, TODAY);
    expect(await ctx.live()).toEqual([[TODAY, 212]]);
    expect(await ctx.book()).toEqual(before);
  });

  it("removes a day another device stamped ahead of this clock", async () => {
    const ahead = stampAt("2026-12-16T21:45:00.000Z");
    ctx = await setup({}, [await buildReadingDay({ fieldsUpdatedAt: { deletedAt: ahead } })]);
    await ctx.repository.meta.set("hlcState", ahead); // As the pull advances it.
    await ctx.useCases.removeDay(BOOK_ID, TODAY);
    expect(await ctx.live()).toEqual([]);
  });
});

describe("listForBook", () => {
  it("lists the days newest first, with the finish day", async () => {
    ctx = await setup({ status: "read", finishedOn: "2026-12-14" }, [
      await buildReadingDay({ readOn: "2026-12-10", page: 40 }),
      await buildReadingDay({ readOn: YESTERDAY }),
      await removedReadingDay({ readOn: "2026-12-12" }),
      await insightsOnlyDay({ readOn: "2026-12-11" }),
      await buildReadingDay({ readOn: "2026-12-13", bookId: OTHER_BOOK_ID }),
    ]);
    expect(await ctx.useCases.listForBook(BOOK_ID)).toEqual([
      { day: YESTERDAY, page: null, recorded: true, finished: false },
      { day: "2026-12-14", page: null, recorded: false, finished: true },
      { day: "2026-12-10", page: 40, recorded: true, finished: false },
    ]);
  });

  it("shows a recorded finish day once, with its page", async () => {
    ctx = await setup({ status: "read", finishedOn: YESTERDAY }, [
      await buildReadingDay({ readOn: YESTERDAY, page: 300 }),
    ]);
    expect(await ctx.useCases.listForBook(BOOK_ID)).toEqual([
      { day: YESTERDAY, page: 300, recorded: true, finished: true },
    ]);
  });

  it("is empty for a deleted or unknown book, and full again once restored", async () => {
    await ctx.useCases.markDay(BOOK_ID);
    await ctx.items.deleteItem(BOOK_ID);
    expect(await ctx.useCases.listForBook(BOOK_ID)).toEqual([]);
    expect(await ctx.useCases.listForBook(OTHER_BOOK_ID)).toEqual([]);
    await ctx.items.restoreItem(BOOK_ID);
    expect(await ctx.useCases.listForBook(BOOK_ID)).toHaveLength(1);
  });
});

describe("subscribe", () => {
  it("hears the days and the books, until it stops", async () => {
    const heard = vi.fn();
    const stop = ctx.useCases.subscribe(heard);
    await ctx.useCases.markDay(BOOK_ID);
    expect(heard).toHaveBeenCalledTimes(1);
    await ctx.items.updateItem(BOOK_ID, { rating: 4 });
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    await ctx.useCases.removeDay(BOOK_ID, TODAY);
    await ctx.items.updateItem(BOOK_ID, { rating: 5 });
    expect(heard).toHaveBeenCalledTimes(2);
  });
});
