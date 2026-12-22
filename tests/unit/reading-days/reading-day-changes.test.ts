import { describe, expect, it } from "vitest";

import type { ReadingDayChange } from "@/application/ports/reading-days-repositories";
import {
  declineDay,
  keepDay,
  recordDay,
  removeDay,
  setDayPage,
} from "@/application/reading-days/reading-day-changes";
import type { ReadingEvidence } from "@/application/reading-days/reading-evidence";
import {
  mergeReadingDay,
  readingDayId,
  readingDayToWire,
  wireToReadingDay,
  type ReadingDay,
} from "@/domain/reading-day";
import {
  BOOK_ID,
  DEVICE_ONE,
  DEVICE_TWO,
  buildReadingDay,
  insightsOnlyDay,
  memoryReadingDayStore,
  seededRandom,
  stampAt,
} from "./fixtures";

const DAY = { bookId: BOOK_ID, readOn: "2026-12-16" };
const at = (hour: number, device = DEVICE_ONE, counter = 0): string =>
  stampAt(iso(hour), device, counter);
const iso = (hour: number): string => `2026-12-16T${String(hour).padStart(2, "0")}:00:00.000Z`;

const live = (overrides: Partial<ReadingDay> = {}) =>
  buildReadingDay({
    page: 40,
    createdAt: iso(12),
    fieldsUpdatedAt: { page: at(12), deletedAt: at(12) },
    ...overrides,
  });
const removed = (overrides: Partial<ReadingDay> = {}) => live({ deletedAt: iso(12), ...overrides });

const evidence = (overrides: Partial<ReadingEvidence> = {}): ReadingEvidence => ({
  ...DAY,
  stamp: at(10),
  page: 120,
  insightsOnly: false,
  ...overrides,
});

/** Applies changes one after the other, as one transaction does. */
function run(stored: ReadingDay | undefined, ...changes: ReadingDayChange[]) {
  return changes.reduce((row, change) => change.apply(row) ?? row, stored);
}

describe("recordDay", () => {
  it("creates the day, stamping only what it says", async () => {
    const change = await recordDay({ ...DAY, stamp: at(18) });
    expect(change.id).toBe(await readingDayId(BOOK_ID, "2026-12-16"));
    expect(change.apply(undefined)).toEqual({
      id: change.id,
      ...DAY,
      page: null,
      insightsOnly: false,
      createdAt: iso(18),
      deletedAt: null,
      fieldsUpdatedAt: { deletedAt: at(18) },
    });
    const paged = await recordDay({ ...DAY, stamp: at(18), page: 60 });
    expect(paged.apply(undefined)).toMatchObject({
      page: 60,
      fieldsUpdatedAt: { page: at(18), deletedAt: at(18) },
    });
  });

  it("without a page keeps the stored page, on a live and on a removed day", async () => {
    const change = await recordDay({ ...DAY, stamp: at(18) });
    for (const stored of [await live(), await removed()]) {
      expect(change.apply(stored)).toMatchObject({
        page: 40,
        createdAt: iso(12),
        deletedAt: null,
        fieldsUpdatedAt: { page: at(12), deletedAt: at(18) },
      });
    }
  });

  it("with a page replaces it, and an earlier record changes nothing said later", async () => {
    const later = await recordDay({ ...DAY, stamp: at(18), page: 60 });
    expect(later.apply(await live())).toMatchObject({ page: 60, deletedAt: null });
    const earlier = await recordDay({ ...DAY, stamp: at(10), page: 60 });
    expect(run(await live(), earlier)).toMatchObject({ page: 40, deletedAt: null });
    expect(run(await removed(), earlier)).toMatchObject({ page: 40, deletedAt: iso(12) });
  });

  it("makes an insights-only day a reading day", async () => {
    const change = await recordDay({ ...DAY, stamp: at(21) });
    expect(change.apply(await insightsOnlyDay())?.insightsOnly).toBe(false);
  });
});

describe("removeDay", () => {
  it("removes a live day and leaves its page for « Annuler »", async () => {
    const removal = await removeDay({ ...DAY, stamp: at(18) });
    const row = removal.apply(await live());
    expect(row).toMatchObject({ page: 40, deletedAt: iso(18), insightsOnly: false });
    expect(run(row, await recordDay({ ...DAY, stamp: at(18, DEVICE_ONE, 1) }))).toMatchObject({
      page: 40,
      deletedAt: null,
    });
  });

  it("writes a removed row where none exists", async () => {
    const removal = await removeDay({ ...DAY, stamp: at(18) });
    expect(removal.apply(undefined)).toMatchObject({
      page: null,
      deletedAt: iso(18),
      fieldsUpdatedAt: { deletedAt: at(18) },
    });
  });

  it("loses to a later record and moves an earlier removal forward", async () => {
    expect(run(await live(), await removeDay({ ...DAY, stamp: at(10) }))).toMatchObject({
      deletedAt: null,
    });
    expect(run(await removed(), await removeDay({ ...DAY, stamp: at(18) }))).toMatchObject({
      deletedAt: iso(18),
      fieldsUpdatedAt: { deletedAt: at(18) },
    });
  });

  it("wins over a record with the very same stamp, in both orders", async () => {
    const record = await recordDay({ ...DAY, stamp: at(18), page: 60 });
    const removal = await removeDay({ ...DAY, stamp: at(18) });
    expect(run(undefined, record, removal)?.deletedAt).toBe(iso(18));
    expect(run(undefined, removal, record)?.deletedAt).toBe(iso(18));
  });
});

describe("setDayPage", () => {
  it("sets or clears the page and records the day", async () => {
    const set = await setDayPage({ ...DAY, stamp: at(18), page: 212 });
    const clear = await setDayPage({ ...DAY, stamp: at(18), page: null });
    for (const stored of [undefined, await live(), await removed()]) {
      expect(set.apply(stored)).toMatchObject({ page: 212, deletedAt: null });
      expect(clear.apply(stored)).toMatchObject({
        page: null,
        deletedAt: null,
        fieldsUpdatedAt: { page: at(18), deletedAt: at(18) },
      });
    }
  });

  it("does not replace a page set later", async () => {
    const change = await setDayPage({ ...DAY, stamp: at(10), page: 212 });
    expect(run(await live(), change)?.page).toBe(40);
  });
});

describe("declineDay", () => {
  it("leaves a live day alone, even one kept for the insights", async () => {
    const decline = await declineDay({ ...DAY, stamp: at(18) });
    expect(decline.apply(await live())).toBeUndefined();
    expect(decline.apply(await insightsOnlyDay())).toBeUndefined();
  });

  it("stops the item's own stamp from recording the day", async () => {
    const pageStamp = at(18);
    const decline = await declineDay({ ...DAY, stamp: at(18, DEVICE_ONE, 1) });
    const kept = await keepDay(evidence({ stamp: pageStamp }));
    for (const stored of [undefined, await removed()]) {
      const row = run(stored, decline, kept, kept);
      expect(row?.deletedAt).toBe(iso(18));
    }
  });

  it("still lets a new page change bring the day back", async () => {
    const decline = await declineDay({ ...DAY, stamp: at(18, DEVICE_ONE, 1) });
    const kept = await keepDay(evidence({ stamp: at(19), page: 130 }));
    expect(run(undefined, decline, kept)).toMatchObject({ page: 130, deletedAt: null });
  });
});

describe("keepDay", () => {
  it("writes the evidence under its own stamp", async () => {
    const change = await keepDay(evidence());
    expect(change.apply(undefined)).toEqual({
      id: change.id,
      ...DAY,
      page: 120,
      insightsOnly: false,
      createdAt: iso(10),
      deletedAt: null,
      fieldsUpdatedAt: { page: at(10), deletedAt: at(10) },
    });
  });

  it("twice, or on two devices, gives one identical row", async () => {
    const first = (await keepDay(evidence())).apply(undefined);
    const again = await keepDay(evidence());
    expect(again.apply(first)).toBeUndefined();
    expect(again.apply(undefined)).toEqual(first);
  });

  it("gives the same row whatever the order the evidence is kept in", async () => {
    const page = await keepDay(evidence());
    const started = await keepDay(evidence({ stamp: at(11), page: null }));
    const paused = await keepDay(evidence({ stamp: at(12), page: null, insightsOnly: true }));
    const expected = run(undefined, page, started, paused);
    expect(expected).toMatchObject({ page: 120, insightsOnly: false, createdAt: iso(10) });
    expect(run(undefined, paused, started, page)).toEqual(expected);
    expect(run(undefined, started, paused, page)).toEqual(expected);
  });

  it("never revives a day removed later, or removed with the same stamp", async () => {
    const kept = await keepDay(evidence());
    for (const removalStamp of [at(10), at(10, DEVICE_ONE, 1), at(10, DEVICE_TWO), at(18)]) {
      const removal = await removeDay({ ...DAY, stamp: removalStamp });
      expect(run(undefined, kept, removal, kept)?.deletedAt).not.toBeNull();
      expect(run(undefined, removal, kept)?.deletedAt).not.toBeNull();
    }
  });

  it("does not write again to a removed day it already knows", async () => {
    const kept = await keepDay(evidence());
    const row = run(undefined, kept, await removeDay({ ...DAY, stamp: at(18) }));
    expect(kept.apply(row)).toBeUndefined();
  });

  it("never revives a removed day, whatever the order the devices' rows meet in", async () => {
    const kept = (await keepDay(evidence())).apply(undefined)!;
    const other = (await keepDay(evidence({ stamp: at(9, DEVICE_TWO), page: 90 }))).apply(
      undefined,
    )!;
    const gone = (await removeDay({ ...DAY, stamp: at(11, DEVICE_TWO) })).apply(undefined)!;
    const merge = (a: ReadingDay, b: ReadingDay) =>
      wireToReadingDay(mergeReadingDay(readingDayToWire(a), readingDayToWire(b)));
    const expected = merge(merge(kept, gone), other);
    expect(expected).toMatchObject({ page: 120, deletedAt: iso(11) });
    expect(merge(merge(other, gone), kept)).toEqual(expected);
    expect(merge(gone, merge(other, kept))).toEqual(expected);
  });
});

describe("any sequence of changes", () => {
  it("ends the same in every order, and lives only after a later record", async () => {
    const random = seededRandom(2026);
    for (let round = 0; round < 300; round++) {
      const gestures: { stamp: string; removes: boolean; change: ReadingDayChange }[] = [];
      for (let index = 0; index < 5; index++) {
        const stamp = at(10 + random.int(4), random.pick([DEVICE_ONE, DEVICE_TWO]));
        const page = random.pick([null, 10, 20]);
        const kind = random.int(4);
        gestures.push({
          stamp,
          removes: kind === 0,
          change: await [
            () => removeDay({ ...DAY, stamp }),
            () => recordDay({ ...DAY, stamp }),
            () => setDayPage({ ...DAY, stamp, page }),
            () => keepDay(evidence({ stamp, page, insightsOnly: page === null })),
          ][kind]!(),
        });
      }
      const row = run(undefined, ...gestures.map(({ change }) => change));
      const shuffled = [...gestures].sort(() => random.next() - 0.5);
      expect(run(undefined, ...shuffled.map(({ change }) => change))).toEqual(row);

      const latest = gestures
        .map(({ stamp }) => stamp)
        .sort()
        .at(-1);
      const removedLast = gestures.some(({ stamp, removes }) => removes && stamp === latest);
      expect(row?.deletedAt !== null).toBe(removedLast);
    }
  });
});

describe("the in-memory store", () => {
  it("applies the changes of one write in turn, queues them and notifies once", async () => {
    const store = memoryReadingDayStore();
    let heard = 0;
    store.subscribe(() => (heard += 1));
    const record = await recordDay({ ...DAY, stamp: at(18), page: 60 });
    await store.write([record, await removeDay({ ...DAY, stamp: at(19) })]);
    expect(await store.list()).toEqual([]);
    expect(await store.listByBook(BOOK_ID, { includeDeleted: true })).toHaveLength(1);
    expect(await store.outbox()).toEqual([record.id]);
    await store.write([record]);
    expect(heard).toBe(1);
  });
});
