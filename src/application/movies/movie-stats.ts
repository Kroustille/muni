import type { Item } from "@/domain/item";
import { datedFinishDay } from "@/application/shared/finish-day";
import { DEFAULT_WATCH_TIMEZONE } from "./watch-activity";
import {
  countMoviesFinishedInYear,
  listActivityDaysInRange,
  longestStreakInRange,
} from "./watch-insights";

export type CountRow = { label: string; count: number };

export type MovieStats = {
  year: number;
  finishedByMonth: CountRow[];
  mediaKinds: CountRow[];
  tags: CountRow[];
  franchises: CountRow[];
};

export type MovieYearInReview = {
  year: number;
  moviesWatched: number;
  topTags: CountRow[];
  topFranchises: CountRow[];
  longestStreak: number;
};

/** The day it was watched (`watchedAt`, else the legacy status day); null on an unknown day. */
function finishedOn(item: Item, timeZone: string): string | null {
  return item.type === "movie" ? datedFinishDay(item, timeZone) : null;
}

function watchedMoviesInYear(items: readonly Item[], year: number, timeZone: string): Item[] {
  return items.filter(
    (item) =>
      item.type === "movie" &&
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

export function computeMovieStats(
  items: readonly Item[],
  year: number,
  timeZone: string = DEFAULT_WATCH_TIMEZONE,
): MovieStats {
  const watched = watchedMoviesInYear(items, year, timeZone);
  const monthCounts = Array.from({ length: 12 }, (_, index) => ({
    label: String(index + 1),
    count: 0,
  }));
  for (const item of watched) {
    const day = finishedOn(item, timeZone);
    if (!day) continue;
    monthCounts[Number(day.slice(5, 7)) - 1].count += 1;
  }
  return {
    year,
    finishedByMonth: monthCounts,
    mediaKinds: tally(watched.map((item) => item.mediaKind)),
    tags: tally(watched.flatMap((item) => item.tags ?? [])),
    franchises: tally(watched.map((item) => item.franchiseName)),
  };
}

export function buildMovieYearInReview(
  items: readonly Item[],
  year: number,
  timeZone: string = DEFAULT_WATCH_TIMEZONE,
): MovieYearInReview {
  const stats = computeMovieStats(items, year, timeZone);
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const days = listActivityDaysInRange(items, from, to, timeZone);
  return {
    year,
    moviesWatched: countMoviesFinishedInYear(items, year, timeZone),
    topTags: stats.tags.slice(0, 3),
    topFranchises: stats.franchises.slice(0, 3),
    longestStreak: longestStreakInRange(days, from, to),
  };
}
