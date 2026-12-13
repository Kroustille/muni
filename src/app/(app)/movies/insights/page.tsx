"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import {
  computeStreak,
  countMoviesFinishedInYear,
  heatmapForYear,
} from "@/application/movies/watch-insights";
import { buildMovieYearInReview, computeMovieStats } from "@/application/movies/movie-stats";
import { DEFAULT_WATCH_TIMEZONE } from "@/application/movies/watch-activity";
import { getItemUseCases } from "@/composition/client";
import type { Item } from "@/domain/item";
import { displayDate } from "@/components/format-date";
import { DetailBackLink } from "@/components/DetailBackLink";
import { cardClasses } from "@/components/ui/Card";
import { t, tPlural } from "@/i18n";

export default function MovieInsightsPage() {
  const year = new Date().getFullYear();
  const [movies, setMovies] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const items = await getItemUseCases().then((uc) => uc.listItems("movie"));
    setMovies(items);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const finished = useMemo(() => countMoviesFinishedInYear(movies, year), [movies, year]);
  const heatmap = useMemo(() => heatmapForYear(movies, year), [movies, year]);
  const activeDays = useMemo(
    () => new Set(heatmap.filter((cell) => cell.active).map((cell) => cell.date)),
    [heatmap],
  );
  const todayKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: DEFAULT_WATCH_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const streak = computeStreak(activeDays, todayKey);
  const stats = useMemo(() => computeMovieStats(movies, year), [movies, year]);
  const review = useMemo(() => buildMovieYearInReview(movies, year), [movies, year]);

  if (loading) {
    return <main className="p-4" aria-busy="true" />;
  }

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-8 p-4">
      <div className="flex flex-col gap-1">
        <DetailBackLink href="/lists/movies" label={t("list.movies")} />
        <h1>{t("movies.insights.stats")}</h1>
      </div>

      <p className="text-sm text-sourdine">
        {tPlural("movies.insights.finishedInYear", finished, { year })}
      </p>

      {streak > 0 ? <p className="text-sm">{tPlural("movies.insights.streak", streak)}</p> : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">{t("movies.insights.activity")}</h2>
        <div
          className="grid grid-cols-[repeat(auto-fill,minmax(10px,1fr))] gap-1"
          data-testid="watch-heatmap"
        >
          {heatmap.map((cell) => (
            <span
              key={cell.date}
              title={displayDate(cell.date)}
              data-active={cell.active ? "true" : undefined}
              className={`h-3 w-3 rounded-sm ${cell.active ? "bg-aube-vif" : "bg-carte border border-trait"}`}
            />
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-4" data-testid="movie-stats">
        <h2 className="text-lg font-medium">{t("movies.insights.stats")}</h2>
        <p className="text-sm">{tPlural("movies.insights.review.summary", review.moviesWatched)}</p>
        <p className="text-sm">
          {tPlural("movies.insights.review.maxStreak", review.longestStreak)}
        </p>
        {stats.tags[0] ? (
          <p className="text-sm">
            {t("movies.insights.popularTag", { label: stats.tags[0].label })}
          </p>
        ) : null}
      </section>
    </main>
  );
}
