import type { BookMood, Item } from "@/domain/item";
import { DEFAULT_ACTIVITY_TIMEZONE, fieldStampToEpochMs } from "@/application/shared/activity-days";
import { datedFinishDay } from "@/application/shared/finish-day";

export type SuggestMoviesOptions = {
  now?: Date;
  random?: () => number;
};

/** Taste signal: watched in the last 12 months by its finish day; an unknown day still counts. */
function isWatchedInLastYear(item: Item, cutoff: Date): boolean {
  if (item.type !== "movie" || item.status !== "watched") return false;
  const day = datedFinishDay(item, DEFAULT_ACTIVITY_TIMEZONE);
  if (day === null) return true;
  const ms = fieldStampToEpochMs(day);
  return ms == null ? true : ms >= cutoff.getTime();
}

function mostRecentWatchedMood(movies: readonly Item[]): BookMood | null {
  const withMood = movies.filter(
    (item) => item.type === "movie" && item.status === "watched" && item.mood !== null,
  );
  const day = (item: Item) => datedFinishDay(item, DEFAULT_ACTIVITY_TIMEZONE) ?? "";
  withMood.sort((a, b) => day(b).localeCompare(day(a)));
  return withMood[0]?.mood ?? null;
}

function shuffleInPlace<T>(items: T[], random: () => number): void {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [items[index], items[swapIndex]] = [items[swapIndex], items[index]];
  }
}

export function suggestMovies(movies: readonly Item[], options: SuggestMoviesOptions = {}): Item[] {
  const now = options.now ?? new Date();
  const random = options.random ?? Math.random;
  const cutoff = new Date(now);
  cutoff.setMonth(cutoff.getMonth() - 12);

  const movieItems = movies.filter((item) => item.type === "movie");
  const recentlyWatched = movieItems.filter((item) => isWatchedInLastYear(item, cutoff));

  const watchedTags = new Set<string>();
  const watchedFranchises = new Set<string>();
  for (const item of recentlyWatched) {
    for (const tag of item.tags ?? []) watchedTags.add(tag);
    if (item.franchiseName) watchedFranchises.add(item.franchiseName);
  }

  const targetMood = mostRecentWatchedMood(movieItems);

  const candidates = movieItems.filter(
    (item) => item.status === "to_watch" || item.status === null,
  );

  const scored = candidates
    .map((movie) => {
      let score = 0;
      for (const tag of movie.tags ?? []) {
        if (watchedTags.has(tag)) score += 1;
      }
      if (movie.franchiseName && watchedFranchises.has(movie.franchiseName)) score += 2;
      if (targetMood !== null && movie.mood === targetMood) score += 1;
      return { movie, score };
    })
    .filter(({ score }) => score > 0);

  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, 12).map(({ movie }) => movie);
  shuffleInPlace(top, random);
  return top.slice(0, 6);
}
