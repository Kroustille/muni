import { t } from "@/i18n";

/**
 * Label of the recommender field, « Conseillé par », on every type (018 FR-039). With 017 the
 * recommender becomes a Personne: this helper, `recommenderLabel` and `RecommenderField` are the
 * only places to swap.
 */
export function recommendedByLabel(): string {
  return t("field.recommendedBy");
}

/** « Conseillé par Camille »: the recommender as shown in a meta line or the book hero. */
export function recommenderLabel(name: string): string {
  return t("list.meta.recommendedBy").replace("{name}", () => name);
}

/** Label of the step field at `index` (0-based): "Étape 1", "Étape 2"… */
export function recipeStepLabel(index: number): string {
  return t("field.stepNumber").replace("{number}", String(index + 1));
}
