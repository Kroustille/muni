"use client";

import { CircleCheck, X } from "lucide-react";
import { useId, useState } from "react";

import { shiftDay } from "@/components/code-projects/code-projects-format";
import { DayPickerSheet } from "@/components/code-projects/day-picker-sheet";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { t, tPlural } from "@/i18n";
import { formatMonthYearFr, formatWeekdayDateFr } from "@/i18n/format";
import {
  READING_DAYS_FIRST,
  READING_DAYS_MORE,
  groupReadingDays,
  readingDayText,
} from "./reading-days-section-logic";

/** Local until the wiring (026) imports it from `reading-day-use-cases.ts`. */
export type BookReadingDay = {
  day: string;
  page: number | null;
  recorded: boolean;
  finished: boolean;
};

export type ReadingDaysSectionProps = {
  days: readonly BookReadingDay[];
  count: number;
  today: string;
  /** « Déjà noté. », announced; null = nothing to say. */
  notice: string | null;
  onYesterday(): void;
  onPickDay(day: string): Promise<void>;
  onRemove(day: string): void;
};

/**
 * « Jours de lecture » in a book's fiche (026 US2, FR-008): « Hier » and « Autre jour… », then the
 * days by month, newest first. Without any day, only the two buttons show.
 */
export function ReadingDaysSection({
  days,
  count,
  today,
  notice,
  onYesterday,
  onPickDay,
  onRemove,
}: ReadingDaysSectionProps) {
  const titleId = useId();
  const [visible, setVisible] = useState(READING_DAYS_FIRST);
  const [picking, setPicking] = useState(false);
  const { months, hasMore } = groupReadingDays(days, visible);
  const yesterday = shiftDay(today, -1);
  const yesterdayCounts = days.some((row) => row.day === yesterday);

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-2"
      data-testid="reading-days-section"
    >
      <h2 id={titleId} className="surtitre">
        {t("readingDays.section")}
      </h2>
      {count > 0 ? (
        <p className="font-semibold" data-testid="reading-days-count">
          {tPlural("readingDays.count", count)}
        </p>
      ) : null}
      <div className="-ml-3 flex flex-wrap items-center gap-x-1">
        <Button
          variant="quiet"
          size="sm"
          aria-pressed={yesterdayCounts}
          onClick={onYesterday}
          data-testid="reading-days-yesterday"
        >
          {yesterdayCounts ? (
            <CircleCheck className="size-4" strokeWidth={2.25} aria-hidden />
          ) : null}
          {t("readingDays.yesterday")}
        </Button>
        <Button
          variant="quiet"
          size="sm"
          onClick={() => setPicking(true)}
          data-testid="reading-days-other"
        >
          {t("readingDays.otherDay")}
        </Button>
        {/* Always rendered: a live region added with its text is not announced. */}
        <p role="status" className="px-3 text-sm text-sourdine" data-testid="reading-days-notice">
          {notice}
        </p>
      </div>
      {months.map(({ month, days: rows }) => (
        <div key={month} className="flex flex-col">
          <h3 className="text-sm font-semibold text-sourdine first-letter:uppercase">
            {formatMonthYearFr(month)}
          </h3>
          <ul className="flex flex-col">
            {rows.map((row) => (
              <li
                key={row.day}
                className="flex min-h-12 items-center justify-between gap-2 border-b border-trait last:border-b-0"
                data-testid="reading-day"
                data-day={row.day}
              >
                <span className="min-w-0 py-1.5 break-words tabular-nums first-letter:uppercase">
                  {readingDayText(row)}
                </span>
                {row.recorded && !row.finished ? (
                  <IconButton
                    label={t("readingDays.removeA11y", { date: formatWeekdayDateFr(row.day) })}
                    icon={<X className="size-4" strokeWidth={2} />}
                    onClick={() => onRemove(row.day)}
                    data-testid="reading-day-remove"
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {hasMore ? (
        <Button
          variant="quiet"
          size="sm"
          className="-ml-3 self-start"
          onClick={() => setVisible((current) => current + READING_DAYS_MORE)}
          data-testid="reading-days-more"
        >
          {t("readingDays.more")}
        </Button>
      ) : null}
      <DayPickerSheet
        open={picking}
        today={today}
        onClose={() => setPicking(false)}
        onRecord={onPickDay}
        confirmLabel={t("readingDays.otherDayConfirm")}
        testId="reading-day-picker"
      />
    </section>
  );
}
