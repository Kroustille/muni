import type { CodeProgress } from "@/domain/code-progress";
import type { Item } from "@/domain/item";
import { projectDays } from "./project-days";

/**
 * « Tes avancées » on a project page (020 US2, FR-011, FR-014): live days newest first, grouped
 * by month, shown 60 at a time; and the summary « 14 jours d'avancée, dont 5 ce mois-ci ». A day
 * is a recorded day or a day the project's ideas were realized on (024 FR-013, FR-016), once.
 */

export const HISTORY_PAGE = 60;

/** One day of the history: its recorded row, if any, and the ideas realized on it (024). */
export type HistoryDay = {
  /** The row's id, or `ideas:{day}` for a day held only by ideas (a list key, never stored). */
  id: string;
  progressOn: string;
  /** The day's note (only a recorded day has one). */
  note: string | null;
  /** The recorded row, or null for a day held only by ideas. */
  progress: CodeProgress | null;
  ideas: Item[];
};

export type HistoryMonth = {
  /** `YYYY-MM`. */
  month: string;
  days: HistoryDay[];
};

export type ProjectHistory = {
  months: HistoryMonth[];
  /** Days shown (≤ the requested count). */
  shown: number;
  /** Live days in all. */
  total: number;
  hasMore: boolean;
};

const newestFirst = (a: HistoryDay, b: HistoryDay) =>
  a.progressOn < b.progressOn ? 1 : a.progressOn > b.progressOn ? -1 : 0;

/**
 * `rows` and `ideas` are one project's. `kept`: days shown though they no longer count, because
 * their note is being typed or holds words not saved (028 US4); one that counts again is itself.
 */
export function projectHistory(
  rows: readonly CodeProgress[],
  visible: number,
  ideas: readonly Item[] = [],
  kept: readonly HistoryDay[] = [],
): ProjectHistory {
  const own = [...projectDays(rows, ideas).values()].map(
    ({ day, progress, ideas: realized }): HistoryDay => ({
      id: progress?.id ?? `ideas:${day}`,
      progressOn: day,
      note: progress?.note ?? null,
      progress: progress ?? null,
      ideas: realized,
    }),
  );
  const days = new Set(own.map(({ progressOn }) => progressOn));
  const live = [...own, ...kept.filter(({ progressOn }) => !days.has(progressOn))].sort(
    newestFirst,
  );
  const shown = live.slice(0, Math.max(0, visible));
  const months: HistoryMonth[] = [];
  for (const row of shown) {
    const month = row.progressOn.slice(0, 7);
    const last = months.at(-1);
    if (last?.month === month) last.days.push(row);
    else months.push({ month, days: [row] });
  }
  return { months, shown: shown.length, total: own.length, hasMore: live.length > shown.length };
}

export type ProgressSummary = { total: number; thisMonth: number };

/** Live days in all and in `today`'s month; null when there is none (the line hides). */
export function progressSummary(
  rows: readonly CodeProgress[],
  today: string,
  ideas: readonly Item[] = [],
): ProgressSummary | null {
  const month = today.slice(0, 7);
  let total = 0;
  let thisMonth = 0;
  for (const day of projectDays(rows, ideas).keys()) {
    total += 1;
    if (day.startsWith(month)) thisMonth += 1;
  }
  return total === 0 ? null : { total, thisMonth };
}

export type DayLabelKind = "today" | "yesterday" | "weekday" | "otherYear";

function previousDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, date - 1)).toISOString().slice(0, 10);
}

/** How a history row names its day: relative, then the weekday this year, then the full date. */
export function dayLabelKind(day: string, today: string): DayLabelKind {
  if (day === today) return "today";
  if (day === previousDay(today)) return "yesterday";
  return day.slice(0, 4) === today.slice(0, 4) ? "weekday" : "otherYear";
}
