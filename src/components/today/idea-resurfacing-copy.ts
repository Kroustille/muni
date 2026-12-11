import type { ResurfacedIdea } from "@/application/ideas/resurfacing-use-case";
import { t } from "@/i18n";
import { formatLongAgoFr } from "@/i18n/format";

/** « Il y a un mois, tu as noté… » (021 FR-039): the age, first letter capitalised. */
export function resurfacingHeading(idea: Pick<ResurfacedIdea, "notedOn" | "today">): string {
  const ago = formatLongAgoFr(idea.notedOn, idea.today);
  return t("ideas.resurface.heading").replace(
    "{ago}",
    ago.charAt(0).toLocaleUpperCase("fr-FR") + ago.slice(1),
  );
}
