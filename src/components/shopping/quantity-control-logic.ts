import { decimalText, type ShoppingQuantity } from "@/domain/shopping/quantity";
import type { QuantityUnit } from "@/domain/units";
import { t } from "@/i18n";
import { formatQuantityFr } from "@/i18n/format";

export type QuantityUnitChoice = { putForward: QuantityUnit[]; others: QuantityUnit[] };

/**
 * The unit chips a quantity control shows (025 FR-008, FR-011): the put-forward units, the
 * current unit even when it is not one of them, and every other unit once « Autre unité » is
 * open. `more` says whether « Autre unité » still hides some.
 */
export function shownUnits(
  units: QuantityUnitChoice,
  current: QuantityUnit,
  expanded: boolean,
): { chips: QuantityUnit[]; more: boolean } {
  const chips: QuantityUnit[] = [];
  const add = (unit: QuantityUnit) => {
    if (!chips.includes(unit)) chips.push(unit);
  };
  units.putForward.forEach(add);
  if (expanded) units.others.forEach(add);
  add(current);
  return { chips, more: units.others.some((unit) => !chips.includes(unit)) };
}

/** « Quantité : 2,5 L », said after a − / + or a unit chip (FR-026). The default says « 1 ». */
export function quantityAnnouncementFr(q: ShoppingQuantity): string {
  return t("shopping.quantity.announce", {
    value: formatQuantityFr(q) ?? decimalText(q.hundredths),
  });
}
