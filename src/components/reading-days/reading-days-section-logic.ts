import { t } from "@/i18n";
import { formatWeekdayDateFr } from "@/i18n/format";
import type { BookReadingDay } from "@/application/reading-days/reading-day-use-cases";

/** « Jours de lecture » shows the latest 10 days (026 FR-008)… */
export const READING_DAYS_FIRST = 10;
/** … and each « Voir plus » about a month of evenings more. */
export const READING_DAYS_MORE = 30;

export type ReadingDaysMonth = {
  /** `YYYY-MM`. */
  month: string;
  days: BookReadingDay[];
};

/** The `visible` latest days, newest first, by month. */
export function groupReadingDays(
  days: readonly BookReadingDay[],
  visible: number,
): { months: ReadingDaysMonth[]; hasMore: boolean } {
  const shown = [...days]
    .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
    .slice(0, visible);
  const months: ReadingDaysMonth[] = [];
  for (const row of shown) {
    const month = row.day.slice(0, 7);
    const last = months.at(-1);
    if (last?.month === month) last.days.push(row);
    else months.push({ month, days: [row] });
  }
  return { months, hasMore: days.length > shown.length };
}

/** « mercredi 16 décembre · p. 212 », or « mercredi 16 décembre · Terminé » on the finish day. */
export function readingDayText(row: BookReadingDay): string {
  const date = formatWeekdayDateFr(row.day);
  if (row.finished) return `${date} · ${t("readingDays.finished")}`;
  return row.page === null ? date : `${date} · ${t("detail.quotes.pageShort", { page: row.page })}`;
}
