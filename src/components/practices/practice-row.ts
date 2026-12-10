import type { PracticeActivity } from "@/application/practices/practice-activity";
import type { PracticeEntry } from "@/components/nav-config";
import { t, tPlural } from "@/i18n";
import { formatDaysAgoFr } from "@/i18n/format";

export type PracticeRowView = { hint: string; href: string };

/**
 * What a Pratiques row shows: its last-activity line (« Dernière séance hier ») or, with nothing
 * to tell, its static hint. Blank while the device store answers (`activity` null), like the
 * Bibliothèque counts, so the line never flashes from the hint to the activity.
 */
export function practiceRowView(
  entry: PracticeEntry,
  activity: PracticeActivity | null,
  today: string,
): PracticeRowView {
  const fallback = { hint: t(entry.hintKey), href: entry.href };
  if (activity === null) return { hint: "", href: entry.href };
  const { lastKey, todayKey, ongoing, countKey } = entry.activity;
  switch (activity.kind) {
    case "last":
      if (todayKey && activity.date >= today) return { hint: t(todayKey), href: entry.href };
      return {
        hint: t(lastKey).replace("{when}", formatDaysAgoFr(activity.date, today)),
        href: entry.href,
      };
    case "ongoing":
      return ongoing ? { hint: t(ongoing.key), href: ongoing.href(activity.id) } : fallback;
    case "count":
      return countKey ? { hint: tPlural(countKey, activity.count), href: entry.href } : fallback;
    case "none":
      return fallback;
  }
}
