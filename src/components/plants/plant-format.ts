import { formatDaysAgoFr } from "@/i18n/format";
import { t } from "@/i18n";

/** « Dernier arrosage hier », « … le 3 déc. »; calm when nothing was noted yet (no ISO date). */
export function lastWateredLine(date: string | null, todayKey: string): string {
  if (date === null) return t("plants.lastWatered.never");
  return t("plants.lastWatered.line", { when: formatDaysAgoFr(date, todayKey) });
}
