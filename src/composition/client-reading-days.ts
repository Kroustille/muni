import { createHttpReadingDaysRemoteStore } from "../adapters/http/reading-days-remote-store";
import type { MuniDb } from "../adapters/indexeddb/db";
import { createIndexedDbReadingDayStore } from "../adapters/indexeddb/reading-days-repository";
import type { ItemUseCases } from "../application/items";
import type { IdGenerator } from "../application/ports/id-generator";
import type { ItemRepository } from "../application/ports/item-repository";
import {
  createReadingDayUseCases,
  type ReadingDayUseCases,
} from "../application/reading-days/reading-day-use-cases";
import {
  createReadingDaysQuery,
  type ReadingDayLine,
  type ReadingDaysQuery,
} from "../application/reading-days/reading-days-query";
import { pageEvidence, statusEvidence } from "../application/reading-days/reading-evidence";
import {
  createReadingHistory,
  type ReadingHistory,
} from "../application/reading-days/reading-history";
import { createReadingDaysSyncEngine } from "../application/reading-days/sync-engine";
import { wrapUseCasesAfterLocalWrite, type PausableSyncEngine } from "./sync-run";

/** 026 plan § Sync: a new device reads 2 000 days in about five requests. */
const PULL_LIMIT = 500;

/**
 * On the first opening, one row per book or more is written, and the screens' own reads wait
 * behind that transaction. The past can wait until Aujourd'hui is shown.
 */
const FIRST_KEEP_DELAY_MS = 2_000;

/** Each of these may write a row alone, which no item write announces. */
const DAY_WRITES = [
  "markDay",
  "undoMark",
  "setTodayPage",
  "removeDay",
  "restoreDay",
] as const satisfies readonly (keyof ReadingDayUseCases)[];

export type ClientReadingDaysBundle = {
  readingDaysEngine: PausableSyncEngine;
  readingDaysQuery: ReadingDaysQuery;
  /** The same query, with the days from before 026 even while no row holds them yet. */
  wholeReadingDaysQuery: ReadingDaysQuery;
  /** Awaited before any use case is handed out (`ReadingHistory.prepare`). */
  prepareHistory(): Promise<void>;
  /** `ReadingHistory.keep`; the pass of the first opening leaves the first screen alone. */
  keepHistory(): Promise<void>;
  insightDays: ReadingHistory["insightDays"];
  /** After a sync run: keeps what it brought, and has it sent when that wrote days. */
  keepAfterSync(): Promise<void>;
  /** The use cases over the app's item use cases, which are composed later. */
  readingDayUseCases(
    items: Pick<ItemUseCases, "getItem" | "updateItem" | "subscribe">,
  ): ReadingDayUseCases;
};

type DayRange = Parameters<ReadingDaysQuery["list"]>[0];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * 026 Jours de lecture: store, query, history, use cases and the `/api/sync/reading-days` engine.
 * A write schedules a sync and nothing else: no goal and no réalisation counts reading days.
 */
export function wireClientReadingDays(deps: {
  db: MuniDb;
  items: ItemRepository;
  idGenerator: IdGenerator;
  now: () => number;
  scheduleSync: () => void;
}): ClientReadingDaysBundle {
  const { db, items, idGenerator, now, scheduleSync } = deps;
  const { meta } = items;
  const days = createIndexedDbReadingDayStore(db);
  const readingDaysQuery = createReadingDaysQuery({ items, days });
  const history = createReadingHistory({ items, days, meta, now });

  /** Set on the first opening on a device with books, until its past may be written. */
  let firstScreen: Promise<void> | undefined;

  async function prepareHistory(): Promise<void> {
    const opened = await meta.get("readingDaysFirstOpen").catch(() => undefined);
    await history.prepare();
    // A new device has nothing to keep: its first sync must not wait.
    if (opened !== undefined) return;
    const books = await db.countFromIndex("items", "type", "book").catch(() => 0);
    if (books === 0) return;
    firstScreen = sleep(FIRST_KEEP_DELAY_MS).then(() => history.keep());
  }

  async function keepHistory(): Promise<void> {
    await firstScreen;
    firstScreen = undefined;
    await history.keep();
  }

  /** What the books' stamps say was read in `range`, by day: what `keep` is about to write. */
  async function unkeptLines(range: DayRange): Promise<ReadingDayLine[]> {
    const books = await items.query({ type: "book" });
    return books.flatMap((book) =>
      [pageEvidence(book), ...statusEvidence(book)]
        .filter((found) => found !== null)
        .filter(({ insightsOnly }) => !insightsOnly)
        .filter(({ readOn }) => readOn >= range.startDate && readOn <= range.endDate)
        .map(({ bookId, readOn: day, page }) => ({
          bookId,
          title: book.title,
          day,
          page,
          finished: false,
        })),
    );
  }

  return {
    readingDaysEngine: createReadingDaysSyncEngine({
      meta,
      remote: createHttpReadingDaysRemoteStore({
        fetch: globalThis.fetch.bind(globalThis),
        baseUrl: "",
      }),
      days,
      idGenerator,
      pullLimit: PULL_LIMIT,
      now,
      sleep,
    }),
    readingDaysQuery,
    wholeReadingDaysQuery: {
      ...readingDaysQuery,
      async list(range) {
        if (firstScreen === undefined) return readingDaysQuery.list(range);
        const lines = await Promise.all([readingDaysQuery.list(range), unkeptLines(range)]);
        return lines.flat().sort((a, b) => a.day.localeCompare(b.day));
      },
    },
    prepareHistory,
    keepHistory,
    insightDays: () => history.insightDays(),
    async keepAfterSync() {
      let wrote = false;
      const stop = days.subscribe(() => {
        wrote = true;
      });
      await keepHistory();
      stop();
      if (wrote) scheduleSync();
    },
    readingDayUseCases: (itemUseCases) =>
      wrapUseCasesAfterLocalWrite(
        createReadingDayUseCases({ items: itemUseCases, days, meta, idGenerator, now }),
        DAY_WRITES,
        scheduleSync,
      ),
  };
}
