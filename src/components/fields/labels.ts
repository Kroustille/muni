import { t } from "@/i18n";

/**
 * Label of the recommender field, « Conseillé par », on every type (018 FR-039); with
 * `recommenderLabel`, the only place that says it.
 */
export function recommendedByLabel(): string {
  return t("field.recommendedBy");
}

/** « Conseillé par Camille »: the recommender as shown in a meta line or the book hero. */
export function recommenderLabel(name: string): string {
  return t("list.meta.recommendedBy", { name });
}
