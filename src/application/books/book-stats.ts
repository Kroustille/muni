import type { Item } from "@/domain/item";
import { datedFinishDay } from "@/application/shared/finish-day";
import { DEFAULT_READING_TIMEZONE } from "./reading-activity";
import {
  countBooksFinishedInYear,
  listActivityDaysInRange,
  longestStreakInRange,
} from "./reading-insights";

export type CountRow = { label: string; count: number };

export type BookStats = {
  year: number;
  finishedByMonth: CountRow[];
  genres: CountRow[];
  tags: CountRow[];
  authors: CountRow[];
  pagesReadTotal: number;
};

export type YearInReview = {
  year: number;
  booksRead: number;
  pagesRead: number;
  topTags: CountRow[];
  topGenres: CountRow[];
  longestStreak: number;
};

/** The day the book was read (explicit, else the legacy status day); null on an unknown day. */
function finishedOn(item: Item, timeZone: string): string | null {
  return item.type === "book" ? datedFinishDay(item, timeZone) : null;
}

function readBooksInYear(items: readonly Item[], year: number, timeZone: string): Item[] {
  return items.filter(
    (item) =>
      item.type === "book" &&
      item.deletedAt == null &&
      finishedOn(item, timeZone)?.startsWith(`${year}-`) === true,
  );
}

function tally(values: (string | null | undefined)[]): CountRow[] {
  const map = new Map<string, number>();
  for (const value of values) {
    if (value == null || value.trim() === "") continue;
    map.set(value, (map.get(value) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "fr"));
}

function pagesForBook(item: Item): number {
  if (item.pagesRead != null) return item.pagesRead;
  if (item.pageCount != null) return item.pageCount;
  return 0;
}

export function computeBookStats(
  items: readonly Item[],
  year: number,
  timeZone: string = DEFAULT_READING_TIMEZONE,
): BookStats {
  const read = readBooksInYear(items, year, timeZone);
  const monthCounts = Array.from({ length: 12 }, (_, index) => ({
    label: String(index + 1),
    count: 0,
  }));
  for (const item of read) {
    const day = finishedOn(item, timeZone);
    if (!day) continue;
    monthCounts[Number(day.slice(5, 7)) - 1].count += 1;
  }
  return {
    year,
    finishedByMonth: monthCounts,
    genres: tally(read.flatMap((item) => item.genres ?? [])),
    tags: tally(read.flatMap((item) => item.tags ?? [])),
    authors: tally(read.map((item) => item.author)),
    pagesReadTotal: read.reduce((sum, item) => sum + pagesForBook(item), 0),
  };
}

/** `days` (026): the reading days « Plus longue série » reads; without them, the item stamps. */
export function buildYearInReview(
  items: readonly Item[],
  year: number,
  timeZone: string = DEFAULT_READING_TIMEZONE,
  days: ReadonlySet<string> = listActivityDaysInRange(
    items,
    `${year}-01-01`,
    `${year}-12-31`,
    timeZone,
  ),
): YearInReview {
  const stats = computeBookStats(items, year, timeZone);
  return {
    year,
    booksRead: countBooksFinishedInYear(items, year, timeZone),
    pagesRead: stats.pagesReadTotal,
    topTags: stats.tags.slice(0, 3),
    topGenres: stats.genres.slice(0, 3),
    longestStreak: longestStreakInRange(days, `${year}-01-01`, `${year}-12-31`),
  };
}
