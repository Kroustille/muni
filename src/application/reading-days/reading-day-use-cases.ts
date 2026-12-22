import {
  normalizePagesReadForStatus,
  pagesReadApplicable,
  parsePagesReadInput,
} from "@/application/books/book-pause-lending";
import { createFitnessHlc } from "@/application/fitness/hlc";
import type { ItemUseCases } from "@/application/items";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { MetaStore } from "@/application/ports/item-repository";
import type { ReadingDayStore } from "@/application/ports/reading-days-repositories";
import { DEFAULT_ACTIVITY_TIMEZONE, toLocalDateKey } from "@/application/shared/activity-days";
import { datedFinishDay } from "@/application/shared/finish-day";
import type { BookStatus, Item } from "@/domain/item";
import { validateReadingDay, type ReadingDay } from "@/domain/reading-day";
import { recordDay, removeDay, setDayPage } from "./reading-day-changes";

/**
 * « J'ai lu aujourd'hui » (026 US1, US2): marking a day, correcting it, and « Où en es-tu ? ». A
 * tap on a day already recorded writes nothing (FR-005), and the finish day counts as recorded
 * (D10).
 */

/** One day of a book's « Jours de lecture ». */
export type BookReadingDay = {
  day: string;
  page: number | null;
  /** A stored row, so « Retirer ce jour » has something to remove. */
  recorded: boolean;
  /** The book's finish day: it follows « Terminé quand ? » and cannot be removed. */
  finished: boolean;
};

export type MarkResult =
  | { kind: "already_recorded"; bookId: string; day: string }
  | {
      kind: "recorded";
      bookId: string;
      day: string;
      /** The status the mark changed to « En cours », for `undoMark`; null when it changed none. */
      previousStatus: "to_read" | "paused" | null;
    };

export type ReadingDayErrorCode = "invalid_day" | "future_day" | "book_not_found";

export class ReadingDayError extends Error {
  constructor(readonly code: ReadingDayErrorCode) {
    super(code);
    this.name = "ReadingDayError";
  }
}

export type ReadingDayUseCases = {
  /** The Europe/Paris day. */
  today(): string;
  /**
   * Records `day` (today by default). Today also moves an « À lire » or « En pause » book to
   * « En cours », in the same write (FR-004).
   */
  markDay(bookId: string, day?: string): Promise<MarkResult>;
  /** « Annuler »: removes what the mark recorded and puts the status back. */
  undoMark(result: MarkResult): Promise<void>;
  /** « Où en es-tu ? »: the page reached today; blank clears the day's page. Null = saved. */
  setTodayPage(bookId: string, text: string): Promise<"invalid" | "tooHigh" | null>;
  /** « Retirer ce jour »: the book's page and status stay (FR-011). */
  removeDay(bookId: string, day: string): Promise<void>;
  /** « Annuler » of a removal: the day comes back with its page. */
  restoreDay(bookId: string, day: string): Promise<void>;
  /** The book's days, newest first, finish day included; none for a deleted book. */
  listForBook(bookId: string): Promise<BookReadingDay[]>;
  subscribe(listener: () => void): () => void;
};

export function createReadingDayUseCases(deps: {
  items: Pick<ItemUseCases, "getItem" | "updateItem" | "subscribe">;
  days: ReadingDayStore;
  meta: MetaStore;
  idGenerator: IdGenerator;
  now: () => number;
  timeZone?: string;
}): ReadingDayUseCases {
  const { items, days } = deps;
  const timeZone = deps.timeZone ?? DEFAULT_ACTIVITY_TIMEZONE;
  const hlc = createFitnessHlc(deps.meta, deps.idGenerator, deps.now);
  const today = (): string => toLocalDateKey(new Date(deps.now()).toISOString(), timeZone)!;

  // One gesture at a time: each reads the day before writing it, so two quick taps make one.
  let queue: Promise<unknown> = Promise.resolve();
  const serialized = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };

  function assertDay(day: string): void {
    const refusal = validateReadingDay(day, today());
    if (refusal !== null) throw new ReadingDayError(refusal);
  }

  async function liveBook(id: string): Promise<Item | null> {
    const book = await items.getItem(id);
    return book === undefined || book.type !== "book" || book.deletedAt !== null ? null : book;
  }

  async function requireBook(id: string): Promise<Item> {
    const book = await liveBook(id);
    if (book === null) throw new ReadingDayError("book_not_found");
    return book;
  }

  /** The days the book was read; the ones only `/books/insights` shows are not. */
  async function recordedDays(bookId: string): Promise<ReadingDay[]> {
    return (await days.listByBook(bookId)).filter((row) => !row.insightsOnly);
  }

  async function recordedDay(bookId: string, day: string): Promise<ReadingDay | undefined> {
    return (await recordedDays(bookId)).find((row) => row.readOn === day);
  }

  async function dayKey(bookId: string, readOn: string) {
    return { bookId, readOn, stamp: await hlc.nextFieldStamp() };
  }

  return {
    today,

    markDay: (bookId, day) =>
      serialized(async () => {
        const wanted = day ?? today();
        assertDay(wanted);
        const book = await requireBook(bookId);
        const recorded = (await recordedDay(bookId, wanted)) !== undefined;
        if (recorded || datedFinishDay(book, timeZone) === wanted) {
          return { kind: "already_recorded", bookId, day: wanted };
        }
        const { status } = book;
        if (wanted === today() && (status === "to_read" || status === "paused")) {
          const reading = { kind: "mark", day: wanted } as const;
          await items.updateItem(bookId, { status: "reading" }, { reading });
          return { kind: "recorded", bookId, day: wanted, previousStatus: status };
        }
        await days.write([await recordDay(await dayKey(bookId, wanted))]);
        return { kind: "recorded", bookId, day: wanted, previousStatus: null };
      }),

    undoMark: (result) =>
      serialized(async () => {
        if (result.kind === "already_recorded") return;
        const { bookId, day, previousStatus } = result;
        const book = previousStatus === null ? null : await liveBook(bookId);
        // A status chosen since the mark is a later gesture: it stays.
        if (previousStatus !== null && book?.status === "reading") {
          const pagesRead = normalizePagesReadForStatus(previousStatus, book.pagesRead);
          await items.updateItem(
            bookId,
            { status: previousStatus, pagesRead },
            { reading: { kind: "unmark", day } },
          );
          return;
        }
        await days.write([await removeDay(await dayKey(bookId, day))]);
      }),

    setTodayPage: (bookId, text) =>
      serialized(async () => {
        const book = await requireBook(bookId);
        const day = today();
        const page = parsePagesReadInput(text);
        if (page === null) {
          if (text.trim() !== "") return "invalid";
          // Nothing to clear must not record a day.
          if (((await recordedDay(bookId, day))?.page ?? null) === null) return null;
        } else {
          if (book.pageCount !== null && page > book.pageCount) return "tooHigh";
          if (pagesReadApplicable(book.status as BookStatus)) {
            await items.updateItem(bookId, { pagesRead: page });
          }
          if ((await recordedDay(bookId, day))?.page === page) return null;
        }
        await days.write([await setDayPage({ ...(await dayKey(bookId, day)), page })]);
        return null;
      }),

    removeDay: (bookId, day) =>
      serialized(async () => days.write([await removeDay(await dayKey(bookId, day))])),

    restoreDay: (bookId, day) =>
      serialized(async () => {
        assertDay(day);
        await days.write([await recordDay(await dayKey(bookId, day))]);
      }),

    async listForBook(bookId) {
      const [book, rows] = await Promise.all([liveBook(bookId), recordedDays(bookId)]);
      if (book === null) return [];
      const finishDay = datedFinishDay(book, timeZone);
      const listed = rows.map(({ readOn, page }) => ({
        day: readOn,
        page,
        recorded: true,
        finished: readOn === finishDay,
      }));
      if (finishDay !== null && !listed.some(({ finished }) => finished)) {
        listed.push({ day: finishDay, page: null, recorded: false, finished: true });
      }
      return listed.sort((a, b) => (a.day < b.day ? 1 : -1));
    },

    subscribe(listener) {
      const stops = [days.subscribe(listener), items.subscribe(listener)];
      return () => stops.forEach((stop) => stop());
    },
  };
}
