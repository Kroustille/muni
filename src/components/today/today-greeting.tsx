import Link from "next/link";
import type { TodayGreeting as Greeting } from "@/application/today/greeting";
import { SETTINGS_LINK } from "@/components/nav-config";
import { iconButtonClasses } from "@/components/ui/button-styles";
import { t } from "@/i18n";
import { formatWeekdayDateFr } from "@/i18n/format";

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const SettingsIcon = SETTINGS_LINK.icon;

/**
 * Réglages (016 ui-routes, amended 2026-12-10): a quiet gear at the top right of Aujourd'hui on
 * the phone (like « Réglages du sport » in the Sport header), inside the safe area like the rest
 * of the screen. Desktop has the sidebar's link.
 */
function SettingsGear() {
  const label = t(SETTINGS_LINK.labelKey);
  return (
    <Link
      href={SETTINGS_LINK.href}
      aria-label={label}
      title={label}
      data-testid="today-settings"
      className={iconButtonClasses({ className: "md:hidden" })}
    >
      <SettingsIcon className="size-5" strokeWidth={1.75} aria-hidden />
    </Link>
  );
}

/**
 * « Mercredi 9 décembre » over « Bonsoir » (Gabarito 800), the Réglages gear on the right. The
 * box keeps its height while the clock is unknown (prerender), so nothing below moves when it
 * fills in.
 */
export function TodayGreeting({ greeting }: { greeting: Greeting | null }) {
  return (
    <header className="flex items-center justify-between gap-3">
      <div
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
      </div>
      <SettingsGear />
    </header>
  );
}
