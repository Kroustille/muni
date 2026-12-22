import "fake-indexeddb/auto";
import { deleteDB } from "idb";
import { describe, expect, it } from "vitest";

import { openMuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbItemRepository } from "@/adapters/indexeddb/item-repository";
import { createIndexedDbReadingDayStore } from "@/adapters/indexeddb/reading-days-repository";
import { createItemUseCases } from "@/application/items";
import { statusChangePatch } from "@/application/lists/list-view";
import { createReadingDayUseCases } from "@/application/reading-days/reading-day-use-cases";
import { createReadingDaysQuery } from "@/application/reading-days/reading-days-query";
import { createReadingHistory } from "@/application/reading-days/reading-history";
import { createReadingDaysSyncEngine } from "@/application/reading-days/sync-engine";
import { datedFinishDay } from "@/application/shared/finish-day";
import { createSyncEngine } from "@/application/sync/engine";
import { itemToWire, type BookStatus } from "@/domain/item";
import { InMemoryRemoteStore } from "../../helpers/in-memory-remote-store";
import {
  inMemoryReadingDaysRemote,
  inMemoryReadingDaysRepository,
} from "../../helpers/in-memory-reading-days-server";
import { buildBook, DEVICE_ONE, DEVICE_TWO, PARIS, seededRandom, stampAt } from "./fixtures";

/**
 * SC-003 (026 T2640): two devices with the app's own stores, use cases and engines, on fake
 * IndexedDB, against in-memory servers. They mark, change pages, remove, undo and finish, offline,
 * syncing now and then (sometimes one group only, sometimes with a gesture in the middle). The
 * expected days come from the gestures alone: for each book and day, the last one decides. A
 * failure is shrunk to the shortest sequence that still fails.
 */

const RUNS = 250;
const STEPS = 30;
const MINUTE = 60_000;
/** The second device's clock is late, by less than the time between two gestures made offline. */
const SLOW_CLOCK_MS = 5 * MINUTE;
const OPENED_AT = Date.parse("2026-12-05T09:00:00.000Z");

const PAGED = "00000000-0000-4000-8000-0000000000a1";
const PAUSED = "00000000-0000-4000-8000-0000000000a2";
const WAITING = "00000000-0000-4000-8000-0000000000a3";
const FINISHED = "00000000-0000-4000-8000-0000000000a4";

/** What both devices and the server held before 026. */
const BOOKS = [
  buildBook({
    id: PAGED,
    title: "En cours",
    status: "reading",
    pagesRead: 120,
    fieldsUpdatedAt: {
      status: stampAt("2026-11-20T20:00:00.000Z"),
      pagesRead: stampAt("2026-12-01T20:00:00.000Z"),
    },
  }),
  buildBook({
    id: PAUSED,
    title: "En pause",
    status: "paused",
    fieldsUpdatedAt: { status: stampAt("2026-11-25T20:00:00.000Z") },
  }),
  buildBook({ id: WAITING, title: "À lire" }),
  buildBook({
    id: FINISHED,
    title: "Lu",
    status: "read",
    finishedOn: "2026-10-10",
    fieldsUpdatedAt: { status: stampAt("2026-12-03T20:00:00.000Z") },
  }),
];
/** The days their stamps told; « En pause » is no reading (FR-021). */
const PAST = [
  { key: `${PAGED} 2026-11-20`, reading: true },
  { key: `${PAGED} 2026-12-01`, reading: true },
  { key: `${PAUSED} 2026-11-25`, reading: false },
];
const PAST_DAYS = ["2026-11-20", "2026-11-25", "2026-11-30", "2026-12-01", "2026-12-04"];
const STATUSES: readonly BookStatus[] = ["to_read", "reading", "paused", "read"];
const PAGES = [0, 40, 120, 200, 201, 300];

type Gesture = {
  kind: "markToday" | "markPast" | "page" | "sheet" | "remove" | "status";
  device: 0 | 1;
  book: string;
  /** Picks the day, page or status. */
  choice: number;
  /** « Annuler », right after. */
  undo: boolean;
  /** Minutes before it; a short time only when both devices are in sync (else 10 or more). */
  after: number;
};
type Step =
  | Gesture
  | { kind: "sync"; device: 0 | 1; groups: "both" | "items" | "days"; busy: boolean }
  | { kind: "meet" };

function randomSteps(seed: number): Step[] {
  const random = seededRandom(seed);
  const device = () => random.int(2) as 0 | 1;
  return Array.from({ length: STEPS }, (): Step => {
    const roll = random.int(20);
    if (roll < 4) return { kind: "meet" };
    if (roll < 8) {
      const groups = random.pick(["both", "both", "items", "days"] as const);
      return { kind: "sync", device: device(), groups, busy: random.int(3) === 0 };
    }
    return {
      kind: random.pick([
        "markToday",
        "markToday",
        "markPast",
        "page",
        "page",
        "sheet",
        "remove",
        "remove",
        "status",
        "status",
      ] as const),
      device: device(),
      book: random.pick([PAGED, PAGED, PAUSED, WAITING, FINISHED]),
      choice: random.int(1_000),
      undo: random.int(3) === 0,
      after: random.pick([1, 1, 1, 20, 90, 600]),
    };
  });
}

/** The gestures, and what they alone say of the days. */
function expectations() {
  const said = new Map<string, { live: boolean; reading: boolean }>();
  const recordedAt = new Map<string, number>();
  for (const { key, reading } of PAST) said.set(key, { live: true, reading });
  return {
    /** When the day was last recorded, on either device. */
    recordedAt: (key: string) => recordedAt.get(key) ?? 0,
    record(key: string, at: number) {
      said.set(key, { live: true, reading: true });
      recordedAt.set(key, at);
    },
    remove: (key: string) =>
      said.set(key, { live: false, reading: said.get(key)?.reading ?? false }),
    keys: (keep: (day: { reading: boolean }) => boolean = () => true) =>
      [...said]
        .filter(([, day]) => day.live && keep(day))
        .map(([key]) => key)
        .sort(),
  };
}

let databases = 0;

async function openDevice(
  servers: {
    items: InMemoryRemoteStore;
    days: ReturnType<typeof inMemoryReadingDaysRepository>;
    now: () => number;
    stampTime: () => Date;
  },
  { deviceId, late }: { deviceId: string; late: number },
) {
  const now = () => servers.now() - late;
  const name = `two-devices-${databases++}`;
  const db = await openMuniDb(name);
  for (const book of BOOKS) await db.put("items", book);
  await db.put("meta", deviceId, "deviceId");

  const repository = createIndexedDbItemRepository(db);
  const { meta } = repository;
  const store = createIndexedDbReadingDayStore(db);
  const idGenerator = { newId: () => crypto.randomUUID() };
  const items = createItemUseCases({
    repository,
    idGenerator,
    now,
    recordsReadingDays: true,
  });
  const days = createReadingDayUseCases({ items, days: store, meta, idGenerator, now });
  const history = createReadingHistory({ items: repository, days: store, meta, now });
  const sleep = async () => undefined;
  const itemsEngine = createSyncEngine({
    repository,
    remote: servers.items,
    items,
    pullLimit: 100,
    now,
    sleep,
  });
  const daysEngine = createReadingDaysSyncEngine({
    meta,
    remote: inMemoryReadingDaysRemote({
      repository: servers.days,
      now: servers.stampTime,
    }),
    days: store,
    idGenerator,
    pullLimit: 100,
    now,
    sleep,
  });
  await history.prepare();

  const bookIds = BOOKS.map(({ id }) => id);
  return {
    items,
    days,
    row: async (bookId: string, day: string) =>
      (await store.listByBook(bookId)).find(({ readOn }) => readOn === day),
    /** As the composition root does: the past before the run, and what it brought after. */
    async sync(groups: "both" | "items" | "days" = "both"): Promise<void> {
      await history.keep();
      await Promise.all([
        ...(groups === "days" ? [] : [itemsEngine.run()]),
        ...(groups === "items" ? [] : [daysEngine.run()]),
      ]);
      await history.keep();
    },
    async liveKeys(): Promise<string[]> {
      const rows = await store.list();
      return rows.map(({ bookId, readOn }) => `${bookId} ${readOn}`).sort();
    },
    /** Everything the device shows and holds, once in sync. */
    async state() {
      const books = await Promise.all(bookIds.map((id) => items.getItem(id)));
      const lines = await createReadingDaysQuery({ items: repository, days: store }).list({
        startDate: "2026-01-01",
        endDate: "2027-12-31",
      });
      return {
        books: books.map((book) => ({ ...book! })),
        rows: (await store.list(undefined, { includeDeleted: true })).sort((a, b) =>
          a.id < b.id ? -1 : 1,
        ),
        lines: lines.map(({ bookId, day }) => `${bookId} ${day}`),
        insights: [...(await history.insightDays())].sort(),
        waiting: (await db.count("outbox")) + (await db.count("readingDayOutbox")),
      };
    },
    async close(): Promise<void> {
      db.close();
      await deleteDB(name);
    },
  };
}

type Device = Awaited<ReturnType<typeof openDevice>>;

/** Runs the steps; throws on the first broken promise. */
async function play(steps: readonly Step[]): Promise<void> {
  let wall = OPENED_AT;
  let requests = 0;
  const servers = {
    items: new InMemoryRemoteStore(),
    days: inMemoryReadingDaysRepository(),
    now: () => wall,
    // Requests take time: no two of them at the very same instant.
    stampTime: () => new Date(wall + requests++),
  };
  servers.items.seed(BOOKS.map((book) => itemToWire(book)));
  const devices: [Device, Device] = [
    await openDevice(servers, { deviceId: DEVICE_ONE, late: 0 }),
    await openDevice(servers, { deviceId: DEVICE_TWO, late: SLOW_CLOCK_MS }),
  ];
  const expected = expectations();
  /** The syncs a gesture is made in the middle of. */
  const running: Promise<void>[] = [];
  /** Per device, the days it removed itself, and when. */
  const removed = [new Map<string, number>(), new Map<string, number>()] as const;
  /** Nothing was done since both devices last synced: a gesture may follow at once. */
  let inSync = false;

  function wait(minutes: number): void {
    wall += Math.max(minutes, inSync ? 1 : 10) * MINUTE;
    // Midnight apart: both clocks are on the same day.
    const hour = new Date(wall).getUTCHours();
    if (hour < 8 || hour >= 21) {
      wall = Math.ceil((wall - 8 * 60 * MINUTE) / 86_400_000) * 86_400_000 + 8 * 60 * MINUTE;
    }
    inSync = false;
  }

  /**
   * Does the gesture on the device; returns its « Annuler », when it has one. `agreed`: both
   * devices held the same rows just before.
   *
   * Left out, a known limit: the « Annuler » of a status change that puts a page back while the
   * other device holds a mark or a removal of that same day it has not sent. The page's new stamp
   * cannot say it is no reading, so the day follows this device's view of it (plan D6).
   */
  async function gesture(
    step: Gesture,
    agreed: boolean,
  ): Promise<(() => Promise<void>) | undefined> {
    const { items, days, row } = devices[step.device];
    const { book: id, choice } = step;
    const today = days.today();
    const book = (await items.getItem(id))!;
    const keeps = book.status === "reading" || book.status === "paused";
    const record = (day: string) => expected.record(`${id} ${day}`, wall);
    const remove = (day: string) => {
      expected.remove(`${id} ${day}`);
      removed[step.device].set(`${id} ${day}`, wall);
    };
    switch (step.kind) {
      case "markToday":
      case "markPast": {
        const day = step.kind === "markToday" ? today : PAST_DAYS[choice % PAST_DAYS.length]!;
        const stored = await row(id, day);
        const known = stored?.insightsOnly === false || datedFinishDay(book, PARIS) === day;
        const result = await days.markDay(id, day);
        expect(result.kind).toBe(known ? "already_recorded" : "recorded");
        if (known) return undefined;
        record(day);
        return async () => {
          await days.undoMark(result);
          remove(day);
        };
      }
      case "page": {
        if (!keeps) return undefined;
        const page = PAGES[choice % PAGES.length]!;
        await items.updateItem(id, { pagesRead: page });
        // `0` in an empty field is no page.
        if (page !== (book.pagesRead ?? 0)) record(today);
        return undefined;
      }
      case "sheet": {
        const page = choice % 5 === 0 ? null : PAGES[choice % PAGES.length]!;
        const stored = await row(id, today);
        const known = stored?.insightsOnly === false ? stored.page : null;
        await days.setTodayPage(id, page === null ? "" : String(page));
        const turned = page !== null && keeps && page !== book.pagesRead;
        if (page !== known || (turned && page !== (book.pagesRead ?? 0))) record(today);
        return undefined;
      }
      case "remove": {
        const listed = (await days.listForBook(id)).filter((day) => day.recorded && !day.finished);
        if (listed.length === 0) return undefined;
        const { day } = listed[choice % listed.length]!;
        await days.removeDay(id, day);
        remove(day);
        return async () => {
          await days.restoreDay(id, day);
          record(day);
        };
      }
      case "status": {
        const status = STATUSES[choice % STATUSES.length]!;
        if (status === book.status) return undefined;
        const { patch, undo } = statusChangePatch(book, status, today);
        await items.updateItem(id, patch);
        if (undo.pagesRead && !agreed) return undefined;
        return async () => {
          await items.updateItem(id, undo, { reading: { kind: "undo" } });
        };
      }
    }
  }

  async function meet(): Promise<void> {
    await Promise.all(running.splice(0));
    // Twice each: the second run brings what the other sent, and the past the first one kept.
    for (let round = 0; round < 3; round++) for (const device of devices) await device.sync();
    inSync = true;
  }

  try {
    for (const step of steps) {
      if (step.kind === "meet") {
        await meet();
        continue;
      }
      const device = devices[step.device];
      if (step.kind === "sync") {
        const run = device.sync(step.groups);
        if (step.busy) running.push(run);
        else await run;
        continue;
      }
      const agreed = inSync;
      wait(step.after);
      const undo = await gesture(step, agreed);
      if (undo !== undefined && step.undo) {
        wall += 3_000;
        await undo();
      }
      await Promise.all(running.splice(0));

      // Removed here, a day is back only after a later gesture.
      const live = new Set(await device.liveKeys());
      for (const [key, at] of removed[step.device]) {
        if (live.has(key) && expected.recordedAt(key) < at) throw new Error(`came back: ${key}`);
      }
    }

    await meet();
    const [one, two] = [await devices[0].state(), await devices[1].state()];
    expect(two).toEqual(one);
    expect(one.waiting).toBe(0);
    const shown = one.rows.filter((row) => row.deletedAt === null);
    const keyOf = (row: { bookId: string; readOn: string }) => `${row.bookId} ${row.readOn}`;
    expect(shown.map(keyOf).sort()).toEqual(expected.keys());

    const finishDays = one.books.flatMap((book) => {
      const day = datedFinishDay(book, PARIS);
      return day === null ? [] : [`${book.id} ${day}`];
    });
    const union = (keys: string[]) => [...new Set([...keys, ...finishDays])].sort();
    expect([...one.lines].sort()).toEqual(union(expected.keys(({ reading }) => reading)));
    const dayOf = (key: string) => key.split(" ")[1]!;
    expect(one.insights).toEqual([...new Set(union(expected.keys()).map(dayOf))].sort());
  } finally {
    await Promise.allSettled(running);
    await Promise.all(devices.map((device) => device.close()));
  }
}

async function failure(steps: readonly Step[]): Promise<Error | null> {
  return play(steps).then(
    () => null,
    (error: Error) => error,
  );
}

/** Drops steps, one at a time, while the rest still fails. */
async function shrink(steps: Step[]): Promise<Step[]> {
  let shortest = steps;
  for (let index = 0; index < shortest.length;) {
    const without = shortest.toSpliced(index, 1);
    if ((await failure(without)) === null) index += 1;
    else shortest = without;
  }
  return shortest;
}

describe("two devices, offline then synced (026 SC-003)", () => {
  it("end with the same days: none lost, none doubled, none back without a gesture", async () => {
    for (let seed = 1; seed <= RUNS; seed++) {
      const steps = randomSteps(seed);
      if ((await failure(steps)) === null) continue;
      const shortest = await shrink(steps);
      const error = await failure(shortest);
      throw new Error(
        `seed ${seed}: ${error?.message}\n${shortest.map((step) => JSON.stringify(step)).join("\n")}`,
      );
    }
  }, 60_000);

  it("removes at once a day the other device just sent, even with a late clock", async () => {
    const day = { book: PAGED, undo: false, after: 1 };
    await play([
      { ...day, kind: "markPast", device: 0, choice: PAST_DAYS.indexOf("2026-12-04") },
      { kind: "meet" },
      { ...day, kind: "remove", device: 1, choice: 0 },
    ]);
  });
});
