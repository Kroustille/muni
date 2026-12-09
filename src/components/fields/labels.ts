import fr from "@/i18n/fr.json";
import { t } from "@/i18n";

/** Mirrors pending `field.recommendedBy` in fr.json (added in T064). */
export function recommendedByLabel(): string {
  const key = "field.recommendedBy";
  return key in fr ? (fr as Record<string, string>)[key] : "Recommandé par";
}

/** Label of the step field at `index` (0-based): "Étape 1", "Étape 2"… */
export function recipeStepLabel(index: number): string {
  return t("field.stepNumber").replace("{number}", String(index + 1));
}
