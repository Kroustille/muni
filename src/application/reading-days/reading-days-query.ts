import type { ItemRepository } from "@/application/ports/item-repository";
import type { ReadingDayStore } from "@/application/ports/reading-days-repositories";
import { DEFAULT_ACTIVITY_TIMEZONE } from "@/application/shared/activity-days";
import { datedFinishDay } from "@/application/shared/finish-day";

/** One book read on one day (026): what the Fil de vie, « Ta semaine » and 027 show and count. */
export type ReadingDayLine = {
  bookId: string;
  title: string;
  /** Europe/Paris calendar day `YYYY-MM-DD`. */
  day: string;
  page: number | null;
  /** The book's finish day: derived, never stored. */
  finished: boolean;
};

export type ReadingDaysQuery = {
  /** Live books only, one line per book and day, finish days included; oldest first. */
  list(range: { startDate: string; endDate: string }): Promise<ReadingDayLine[]>;
  subscribe(listener: () => void): () => void;
};

/**
 * Distinct days for « {n} jours de lecture » (FR-016): 0 when the only days are finish days, so
 * « 1 livre terminé » is never followed by « 1 jour de lecture » for the same evening.
 */
export function countReadingDays(
  lines: readonly Pick<ReadingDayLine, "day" | "finished">[],
): number {
  if (lines.every((line) => line.finished)) return 0;
  return new Set(lines.map((line) => line.day)).size;
}

function compareLines(a: ReadingDayLine, b: ReadingDayLine): number {
  if (a.day !== b.day) return a.day < b.day ? -1 : 1;
  return a.title.localeCompare(b.title, "fr") || (a.bookId < b.bookId ? -1 : 1);
}

export function createReadingDaysQuery(deps: {
  items: Pick<ItemRepository, "query"> & Partial<Pick<ItemRepository, "subscribe">>;
  days: Pick<ReadingDayStore, "list" | "subscribe">;
  timeZone?: string;
}): ReadingDaysQuery {
  const timeZone = deps.timeZone ?? DEFAULT_ACTIVITY_TIMEZONE;

  return {
    async list(range) {
      const [books, rows] = await Promise.all([
        deps.items.query({ type: "book" }),
        deps.days.list(range),
      ]);
      const bookById = new Map(books.map((book) => [book.id, book]));
      const lines = new Map<string, ReadingDayLine>();
      const add = (line: ReadingDayLine) => lines.set(`${line.bookId}:${line.day}`, line);

      for (const row of rows) {
        const book = bookById.get(row.bookId);
        if (book === undefined || row.insightsOnly) continue;
        const { id: bookId, title } = book;
        add({ bookId, title, day: row.readOn, page: row.page, finished: false });
      }
      for (const book of books) {
        const { id: bookId, title } = book;
        const day = datedFinishDay(book, timeZone);
        if (day === null || day < range.startDate || day > range.endDate) continue;
        const page = lines.get(`${bookId}:${day}`)?.page ?? null;
        add({ bookId, title, day, page, finished: true });
      }
      return [...lines.values()].sort(compareLines);
    },

    subscribe(listener) {
      const stops = [deps.days.subscribe(listener), deps.items.subscribe?.(listener)];
      return () => stops.forEach((stop) => stop?.());
    },
  };
}
