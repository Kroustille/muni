import type { BookReadingDay, MarkResult } from "@/application/reading-days/reading-day-use-cases";
import { shiftDay } from "@/components/code-projects/code-projects-format";
import { t } from "@/i18n";
import { formatWeekdayDateFr } from "@/i18n/format";
import { recordedToast } from "./use-read-today-logic";

/** What today is for the book: the finish day counts as recorded, and cannot be removed (D10). */
export function bookToday(
  days: readonly BookReadingDay[],
  today: string,
): { recorded: boolean; todayPage: number | null; canRemove: boolean } {
  const row = days.find(({ day }) => day === today);
  return {
    recorded: row !== undefined,
    todayPage: row?.page ?? null,
    canRemove: row !== undefined && row.recorded && !row.finished,
  };
}

/** The toast of a day noted in « Jours de lecture »; today picked there reads as the button's. */
export function notedToast(
  result: Extract<MarkResult, { kind: "recorded" }>,
  title: string,
  today: string,
): string {
  if (result.day === today) return recordedToast(title, result.previousStatus);
  if (result.day === shiftDay(today, -1)) return t("readingDays.toast.yesterday");
  return t("readingDays.toast.day", { date: formatWeekdayDateFr(result.day) });
}
