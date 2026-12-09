import type { AchievementErrorCode } from "@/application/memories-growth/achievement-use-cases";
import type { Achievement } from "@/domain/achievement";
import { t, type MessageKey } from "@/i18n";

const ERROR_MESSAGE: Record<AchievementErrorCode, MessageKey> = {
  title_required: "validation.titleRequired",
  title_too_long: "progression.achievement.error.titleTooLong",
  invalid_date: "progression.achievement.error.invalidDate",
  future_date: "progression.achievement.error.futureDate",
  body_too_long: "progression.achievement.error.bodyTooLong",
  too_many_links: "progression.achievement.error.tooManyLinks",
  invalid_link: "progression.achievement.error.invalidLink",
  not_found: "progression.achievement.detail.notFound",
  read_only: "progression.achievement.error.readOnly",
};

/** French message for a réalisation that could not be saved. */
export function achievementErrorMessage(code: AchievementErrorCode): string {
  return t(ERROR_MESSAGE[code]);
}

/** « Notée par Muni » or « Ajoutée par toi » (never a badge, a points count or a level). */
export function achievementOriginLabel(achievement: Pick<Achievement, "origin">): string {
  return t(
    achievement.origin === "auto"
      ? "progression.achievement.origin.auto"
      : "progression.achievement.origin.manual",
  );
}

export const ACHIEVEMENTS_HREF = "/progression/realisations";

export const achievementHref = (id: string): string => `${ACHIEVEMENTS_HREF}/${id}`;

/** Réalisations are already newest first; consecutive ones of the same year share a heading. */
export function groupAchievementsByYear(
  achievements: readonly Achievement[],
): { year: string; achievements: Achievement[] }[] {
  const groups: { year: string; achievements: Achievement[] }[] = [];
  for (const achievement of achievements) {
    const year = achievement.earnedOn.slice(0, 4);
    const last = groups.at(-1);
    if (last?.year === year) last.achievements.push(achievement);
    else groups.push({ year, achievements: [achievement] });
  }
  return groups;
}
