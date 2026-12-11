import type { IdeasRecap } from "@/domain/ideas/ideas-recap";
import { t, tPlural } from "@/i18n";

/** « 8 idées notées, 2 réalisées », only the non-zero part when one count is 0 (021 FR-049). */
export function ideasRecapSentence(recap: IdeasRecap): string {
  if (recap.realized === 0) return tPlural("recap.ideas.noted", recap.noted);
  if (recap.noted === 0) return tPlural("recap.ideas.realizedOnly", recap.realized);
  return t("recap.ideas.both")
    .replace("{noted}", tPlural("recap.ideas.noted", recap.noted))
    .replace("{realized}", tPlural("recap.ideas.realizedShort", recap.realized));
}
