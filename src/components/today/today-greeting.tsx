import type { TodayGreeting as Greeting } from "@/application/today/greeting";
import { t } from "@/i18n";
import { formatWeekdayDateFr } from "@/i18n/format";

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * « Mercredi 9 décembre » over « Bonsoir » (Gabarito 800). The box keeps its height while the
 * clock is unknown (prerender), so nothing below moves when it fills in.
 */
export function TodayGreeting({ greeting }: { greeting: Greeting | null }) {
  return (
    <header
      data-testid="today-greeting"
      className="flex min-h-[3.25rem] flex-col justify-end gap-0.5"
    >
      {greeting ? (
        <>
          <p className="text-[0.8125rem] font-medium text-sourdine">
            {capitalized(formatWeekdayDateFr(greeting.dateKey))}
          </p>
          <h1>
            {t(greeting.part === "morning" ? "today.greeting.morning" : "today.greeting.evening")}
          </h1>
        </>
      ) : null}
    </header>
  );
}
