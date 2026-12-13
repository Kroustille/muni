import type { MemoriesHighlights } from "@/domain/memories-highlights";
import { t } from "@/i18n";
import { formatCalendarDateFr } from "@/i18n/format";

export type HighlightRow = {
  key: string;
  kind: "souvenir" | "achievement" | "goal";
  title: string;
  /** What it is and its day: « Souvenir · 8 mars ». */
  meta: string;
  href: string;
  favourite: boolean;
};

const meta = (label: string, day: string, todayKey: string) =>
  `${label} · ${formatCalendarDateFr(day, todayKey)}`;

/**
 * Rows of the récap « Moments forts » (015 US6) in display order: the souvenirs (favourites
 * first, as the query sorted them), then réalisations and goals reached.
 */
export function highlightRows(
  highlights: MemoriesHighlights,
  todayKey: string,
): { souvenirs: HighlightRow[]; moments: HighlightRow[] } {
  const souvenirLabel = t("memories.timeline.kind.souvenir");
  const achievementLabel = t("memories.timeline.kind.achievement");
  const goalLabel = t("memories.timeline.kind.goal");
  return {
    souvenirs: highlights.souvenirs.map((souvenir) => ({
      key: `souvenir:${souvenir.id}`,
      kind: "souvenir",
      title: souvenir.title,
      meta: meta(souvenirLabel, souvenir.occurredOn, todayKey),
      href: `/souvenirs/${souvenir.id}`,
      favourite: souvenir.favourite,
    })),
    moments: [
      ...highlights.achievements.map((achievement): HighlightRow => ({
        key: `achievement:${achievement.id}`,
        kind: "achievement",
        title: achievement.title,
        meta: meta(achievementLabel, achievement.earnedOn, todayKey),
        href: `/progression/realisations/${achievement.id}`,
        favourite: false,
      })),
      ...highlights.goalsCompleted.map((goal): HighlightRow => ({
        key: `goal:${goal.goalId}`,
        kind: "goal",
        title: goal.title,
        meta: meta(goalLabel, goal.completedOn, todayKey),
        href: `/progression/objectifs/${goal.goalId}`,
        favourite: false,
      })),
    ],
  };
}
