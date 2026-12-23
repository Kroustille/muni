"use client";

import { useEffect, useMemo, useState } from "react";

import {
  countBooksFinishedInYear,
  currentStreak,
  heatmapForDays,
} from "@/application/books/reading-insights";
import { buildYearInReview, computeBookStats } from "@/application/books/book-stats";
import { DEFAULT_READING_TIMEZONE } from "@/application/books/reading-activity";
import { toLocalDateKey } from "@/application/shared/activity-days";
import { getItemUseCases, getReadingDaysQuery, getReadingInsightDays } from "@/composition/client";
import type { Item } from "@/domain/item";
import { ReadingGoalSection } from "@/components/books/reading-goal-section";
import { useReadingGoal } from "@/components/books/use-reading-goal";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { displayDate } from "@/components/format-date";
import { DetailBackLink } from "@/components/DetailBackLink";
import { cardClasses } from "@/components/ui/Card";
import { t, tPlural } from "@/i18n";

const MONTH_KEYS = [
  "books.insights.month.0",
  "books.insights.month.1",
  "books.insights.month.2",
  "books.insights.month.3",
  "books.insights.month.4",
  "books.insights.month.5",
  "books.insights.month.6",
  "books.insights.month.7",
  "books.insights.month.8",
  "books.insights.month.9",
  "books.insights.month.10",
  "books.insights.month.11",
] as const;

/** Bursts of writes (a sync pull) are read once, a moment after the last one. */
const RELOAD_DELAY_MS = 150;

export default function BookInsightsPage() {
  const year = new Date().getFullYear();
  const [books, setBooks] = useState<Item[]>([]);
  // Every reading day, finish days included (026 FR-019).
  const [days, setDays] = useState<ReadonlySet<string>>(new Set());
  const { target, refresh: refreshGoal } = useReadingGoal(year);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unsubscribe: (() => void) | undefined;
    let latest = 0;

    const refresh = async () => {
      const read = ++latest;
      const [items, readingDays] = await Promise.all([
        getItemUseCases().then((uc) => uc.listItems("book")),
        getReadingInsightDays(),
      ]);
      if (cancelled || read !== latest) return;
      setBooks(items);
      setDays(readingDays);
      setLoading(false);
    };

    void (async () => {
      const query = await getReadingDaysQuery();
      if (cancelled) return;
      // A day marked, removed or pulled, and a book changed: the grid follows.
      unsubscribe = query.subscribe(() => {
        clearTimeout(timer);
        timer = setTimeout(() => void refresh(), RELOAD_DELAY_MS);
      });
      await refresh();
    })();

    return () => {
      cancelled = true;
      clearTimeout(timer);
      unsubscribe?.();
    };
  }, []);

  const finished = useMemo(() => countBooksFinishedInYear(books, year), [books, year]);
  const heatmap = useMemo(() => heatmapForDays(days, year), [days, year]);
  const todayKey = toLocalDateKey(new Date().toISOString(), DEFAULT_READING_TIMEZONE)!;
  const streak = currentStreak(days, todayKey);
  const stats = useMemo(() => computeBookStats(books, year), [books, year]);
  const review = useMemo(
    () => buildYearInReview(books, year, undefined, days),
    [books, year, days],
  );
  const showYearReview = new Date().getMonth() === 11;

  if (loading || target === undefined) {
    return <main className="p-4" aria-busy="true" />;
  }

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-8 p-4">
      <div className="flex flex-col gap-1">
        <DetailBackLink href="/lists/books" label={t("list.books")} />
        <h1>{t("books.insights.stats")}</h1>
        {/* Without a goal, no number to touch yet. */}
        {target === null ? null : <EditHint />}
      </div>

      <ReadingGoalSection year={year} finished={finished} target={target} onSaved={refreshGoal} />

      {streak > 0 ? <p className="text-sm">{tPlural("books.insights.streak", streak)}</p> : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">{t("books.insights.activity")}</h2>
        <div
          className="grid grid-cols-[repeat(auto-fill,minmax(0.625rem,1fr))] gap-1"
          data-testid="reading-heatmap"
        >
          {heatmap.map((cell) => (
            <span
              key={cell.date}
              title={displayDate(cell.date)}
              data-date={cell.date}
              data-active={cell.active ? "true" : undefined}
              className={`h-3 w-3 rounded-sm ${cell.active ? "bg-aube-vif" : "bg-carte border border-trait"}`}
            />
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-4" data-testid="book-stats">
        <h2 className="text-lg font-medium">{t("books.insights.stats")}</h2>
        <div>
          <h3 className="text-sm font-medium text-sourdine">{t("books.insights.byMonth")}</h3>
          <table className="mt-2 w-full text-sm">
            <tbody>
              {stats.finishedByMonth.map((row, index) => (
                <tr key={row.label}>
                  <td className="py-1">{t(MONTH_KEYS[index])}</td>
                  <td className="py-1 text-right">{row.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <StatsTable title={t("books.insights.table.genres")} rows={stats.genres} />
        <StatsTable title={t("books.insights.table.tags")} rows={stats.tags} />
        <StatsTable title={t("books.insights.table.authors")} rows={stats.authors} />
        <p className="text-sm">
          {t("books.insights.pagesReadTotal", { count: stats.pagesReadTotal })}
        </p>
      </section>

      {showYearReview ? (
        <section
          className={cardClasses({ className: "flex flex-col gap-3" })}
          data-testid="year-in-review"
        >
          <h2 className="text-lg font-medium">{t("books.insights.yearReview", { year })}</h2>
          <p className="text-sm">
            {t("books.insights.review.booksRead", { count: review.booksRead })}
          </p>
          <p className="text-sm">{t("books.insights.review.pages", { count: review.pagesRead })}</p>
          <p className="text-sm">
            {tPlural("books.insights.review.longestStreak", review.longestStreak)}
          </p>
          {review.topGenres.length > 0 ? (
            <p className="text-sm">
              {t("books.insights.review.topGenres", {
                labels: review.topGenres.map((g) => g.label).join(", "),
              })}
            </p>
          ) : null}
          {review.topTags.length > 0 ? (
            <p className="text-sm">
              {t("books.insights.review.topTags", {
                labels: review.topTags.map((g) => g.label).join(", "),
              })}
            </p>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}

function StatsTable({ title, rows }: { title: string; rows: { label: string; count: number }[] }) {
  if (rows.length === 0) return null;
  return (
    <div>
      <h3 className="text-sm font-medium text-sourdine">{title}</h3>
      <table className="mt-2 w-full text-sm">
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <td className="py-1">{row.label}</td>
              <td className="py-1 text-right">{row.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
