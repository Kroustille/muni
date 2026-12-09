import type { AchievementRule } from "../application/memories-growth/achievement-rules";
import { tPlural, type PluralMessageBase } from "../i18n";

/**
 * Title of an auto réalisation, rendered once when it is earned and stored with the row
 * (data-model: stable if the copy changes later): « Premier livre lu », « 10 livres lus ».
 */
export function achievementTitle(rule: AchievementRule, threshold: number): string {
  return tPlural(rule.titleKey as PluralMessageBase, threshold);
}
