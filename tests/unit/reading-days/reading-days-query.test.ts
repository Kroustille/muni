import { describe, expect, it } from "vitest";

import {
  countReadingDays,
  createReadingDaysQuery,
  type ReadingDayLine,
} from "@/application/reading-days/reading-days-query";
import type { Item } from "@/domain/item";
import type { ReadingDay } from "@/domain/reading-day";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import {
  AFTER_MIDNIGHT,
  BOOK_ID,
  OTHER_BOOK_ID,
  buildBook,
  buildReadingDay,
  insightsOnlyDay,
  memoryReadingDayStore,
  removedReadingDay,
  stampAt,
} from "./fixtures";

const WEEK = { startDate: "2026-12-14", endDate: "2026-12-20" };

async function setup(books: Item[], days: ReadingDay[] = []) {
  const items = new InMemoryItemRepository();
  for (const book of books) await items.put(book, { enqueue: false });
  const store = memoryReadingDayStore(days);
  return { items, store, query: createReadingDaysQuery({ items, days: store }) };
}

const line = (overrides: Partial<ReadingDayLine> = {}): ReadingDayLine => ({
  bookId: BOOK_ID,
  title: "Monte-Cristo",
  day: "2026-12-16",
  page: null,
  finished: false,
  ...overrides,
});

const reading = buildBook({ title: "Monte-Cristo", status: "reading" });
const finishedOn = (day: string | null, overrides: Partial<Item> = {}) =>
  buildBook({ title: "Monte-Cristo", status: "read", finishedOn: day, ...overrides });

describe("createReadingDaysQuery", () => {
  it("gives one line per book and day inside the range, both ends included, oldest first", async () => {
    const other = buildBook({ id: OTHER_BOOK_ID, title: "Dune", status: "paused" });
    const { query } = await setup(
      [reading, other],
      await Promise.all([
        buildReadingDay({ readOn: "2026-12-20" }),
        buildReadingDay({ readOn: "2026-12-14", page: 40 }),
        buildReadingDay({ readOn: "2026-12-14", bookId: OTHER_BOOK_ID }),
        buildReadingDay({ readOn: "2026-12-13" }),
        buildReadingDay({ readOn: "2026-12-21" }),
      ]),
    );
    expect(await query.list(WEEK)).toEqual([
      line({ bookId: OTHER_BOOK_ID, title: "Dune", day: "2026-12-14" }),
      line({ day: "2026-12-14", page: 40 }),
      line({ day: "2026-12-20" }),
    ]);
  });

  it("adds the finish day of the range, recorded or legacy", async () => {
    const { query } = await setup([finishedOn("2026-12-15")]);
    expect(await query.list(WEEK)).toEqual([line({ day: "2026-12-15", finished: true })]);
    const legacy = await setup([
      finishedOn(null, { fieldsUpdatedAt: { read: stampAt(AFTER_MIDNIGHT) } }),
      finishedOn("2026-12-13", { id: OTHER_BOOK_ID }),
    ]);
    expect(await legacy.query.list(WEEK)).toEqual([line({ day: "2026-12-17", finished: true })]);
  });

  it("gives a recorded finish day once, with its page", async () => {
    const { query } = await setup(
      [finishedOn("2026-12-16")],
      [await buildReadingDay({ page: 412 })],
    );
    expect(await query.list(WEEK)).toEqual([line({ page: 412, finished: true })]);
  });

  it("gives nothing for a finish on an unknown day", async () => {
    const { query } = await setup([finishedOn(null, { finishDateUnknown: true })]);
    expect(await query.list(WEEK)).toEqual([]);
  });

  it("leaves out removed and insights-only days, and deleted or missing books", async () => {
    const { query } = await setup(
      [reading, finishedOn("2026-12-16", { id: OTHER_BOOK_ID, deletedAt: AFTER_MIDNIGHT })],
      await Promise.all([
        removedReadingDay({ readOn: "2026-12-15" }),
        insightsOnlyDay({ readOn: "2026-12-16" }),
        buildReadingDay({ bookId: OTHER_BOOK_ID, readOn: "2026-12-17" }),
        buildReadingDay({ bookId: "00000000-0000-4000-8000-000000000009" }),
      ]),
    );
    expect(await query.list(WEEK)).toEqual([]);
  });

  it("follows a finish day that changes, and keeps the day recorded there", async () => {
    const { items, query } = await setup(
      [finishedOn("2026-12-16")],
      [await buildReadingDay({ page: 412 })],
    );
    await items.put(finishedOn("2026-12-18"), { enqueue: false });
    expect(await query.list(WEEK)).toEqual([
      line({ page: 412 }),
      line({ day: "2026-12-18", finished: true }),
    ]);
    await items.put(reading, { enqueue: false });
    expect(await query.list(WEEK)).toEqual([line({ page: 412 })]);
  });

  it("wakes its listeners for an item or a day, until they leave", async () => {
    const { items, store, query } = await setup([reading]);
    let heard = 0;
    const stop = query.subscribe(() => (heard += 1));
    await items.put(reading, { enqueue: false });
    const day = await buildReadingDay();
    await store.write([{ id: day.id, apply: () => day }]);
    expect(heard).toBe(2);
    stop();
    await items.put(reading, { enqueue: false });
    await store.write([{ id: day.id, apply: () => day }]);
    expect(heard).toBe(2);
  });

  it("works with items that cannot be subscribed to", async () => {
    const store = memoryReadingDayStore();
    const query = createReadingDaysQuery({ items: { query: async () => [] }, days: store });
    expect(() => query.subscribe(() => undefined)()).not.toThrow();
  });
});

describe("countReadingDays", () => {
  it("counts days, not books", () => {
    expect(countReadingDays([])).toBe(0);
    expect(countReadingDays([line(), line({ bookId: OTHER_BOOK_ID })])).toBe(1);
  });

  it("is 0 when the only days are finish days, else counts them too", () => {
    const finish = line({ day: "2026-12-19", finished: true });
    expect(countReadingDays([finish, line({ day: "2026-12-18", finished: true })])).toBe(0);
    const three = ["2026-12-14", "2026-12-15", "2026-12-16"].map((day) => line({ day }));
    expect(countReadingDays([...three, finish])).toBe(4);
  });
});
