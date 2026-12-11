import type { CodeProgress } from "@/domain/code-progress";

/**
 * « Tes avancées » on a project page (020 US2, FR-011, FR-014): live days newest first, grouped
 * by month, shown 60 at a time; and the summary « 14 jours d'avancée, dont 5 ce mois-ci ».
 */

export const HISTORY_PAGE = 60;

export type HistoryMonth = {
  /** `YYYY-MM`. */
  month: string;
  days: CodeProgress[];
};

export type ProjectHistory = {
  months: HistoryMonth[];
  /** Days shown (≤ the requested count). */
  shown: number;
  /** Live days in all. */
  total: number;
  hasMore: boolean;
};

const newestFirst = (a: CodeProgress, b: CodeProgress) =>
  a.progressOn < b.progressOn ? 1 : a.progressOn > b.progressOn ? -1 : 0;

export function projectHistory(rows: readonly CodeProgress[], visible: number): ProjectHistory {
  const live = rows.filter((row) => row.deletedAt === null).sort(newestFirst);
  const shown = live.slice(0, Math.max(0, visible));
  const months: HistoryMonth[] = [];
  for (const row of shown) {
    const month = row.progressOn.slice(0, 7);
    const last = months.at(-1);
    if (last?.month === month) last.days.push(row);
    else months.push({ month, days: [row] });
  }
  return { months, shown: shown.length, total: live.length, hasMore: live.length > shown.length };
}

export type ProgressSummary = { total: number; thisMonth: number };

/** Live days in all and in `today`'s month; null when there is none (the line hides). */
export function progressSummary(
  rows: readonly CodeProgress[],
  today: string,
): ProgressSummary | null {
  const month = today.slice(0, 7);
  let total = 0;
  let thisMonth = 0;
  for (const row of rows) {
    if (row.deletedAt !== null) continue;
    total += 1;
    if (row.progressOn.startsWith(month)) thisMonth += 1;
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
