"use client";

import { useId } from "react";
import type { WeekDayState, WeekDaysView } from "@/domain/fitness/adherence";
import { t, tPlural } from "@/i18n";
import { formatWeekDayInitial, formatWeekDayLabel } from "./fitness-format";

/** Filled dot = fait, ring = prévu, short dash = passé, nothing = rien (ui-routes § Sport home). */
function StateMark({ state }: { state: WeekDayState }) {
  switch (state) {
    case "done":
      return <span className="block size-2.5 rounded-full bg-sport" />;
    case "planned":
      return <span className="block size-2.5 rounded-full border-2 border-sport" />;
    case "skipped":
      return <span className="my-1 block h-0.5 w-2.5 rounded-full bg-sourdine" />;
    default:
      return <span className="block size-2.5" />;
  }
}

/**
 * « Cette semaine » (019 FR-063, A7): Monday to Sunday with the weekday initial, the date and a
 * mark for each day, read whole by a screen reader (« Mardi 8 déc. : 1 séance faite »), then
 * « 2 séances cette semaine ». A week without a séance writes no « 0 ».
 */
export function WeekStrip({ view, todayKey }: { view: WeekDaysView; todayKey: string }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} data-testid="fitness-week-strip">
      <h2 id={titleId} className="surtitre mb-2">
        {t("fitness.home.week.title")}
      </h2>
      <ol className="grid grid-cols-7 gap-1 rounded-card border border-trait bg-carte px-1 py-2">
        {view.days.map((day) => {
          const today = day.calendarDate === todayKey;
          return (
            <li key={day.calendarDate} className="flex justify-center">
              <span
                role="img"
                aria-label={formatWeekDayLabel(day, todayKey)}
                data-testid="fitness-week-day"
                data-date={day.calendarDate}
                data-state={day.state}
                className="flex flex-col items-center gap-1"
              >
                <span className="text-xs text-sourdine">
                  {formatWeekDayInitial(day.calendarDate)}
                </span>
                <span
                  className={`flex size-8 items-center justify-center rounded-full text-sm tabular-nums text-encre ${
                    today ? "bg-aube-pale font-bold" : ""
                  }`}
                >
                  {Number(day.calendarDate.slice(8))}
                </span>
                <StateMark state={day.state} />
              </span>
            </li>
          );
        })}
      </ol>
      {view.completedCount > 0 ? (
        <p className="mt-2 text-sm text-sourdine" data-testid="fitness-week-count">
          {tPlural("fitness.home.weekCount", view.completedCount)}
        </p>
      ) : null}
    </section>
  );
}
