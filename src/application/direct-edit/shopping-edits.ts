import { shoppingQuantityOf, shoppingQuantityPatch } from "@/domain/shopping/item-quantity";
import { findProduct } from "@/domain/shopping/product-lookup";
import {
  DEFAULT_QUANTITY,
  parseNumberInput,
  stepQuantity,
  type ShoppingQuantity,
} from "@/domain/shopping/quantity";
import type { QuantityUnit } from "@/domain/units";

import { itemEdit, type ItemFieldEdit } from "./work-edits";

/*
 * What a shopping line's page writes (025 US4, 028). Each edit reads the line as it is now, so two
 * quick taps on + both count, and `items.ts` writes number, unit and précision with one stamp (025
 * FR-030).
 */

function quantityEdit(
  id: string,
  next: (current: ShoppingQuantity, title: string) => ShoppingQuantity | null,
): ItemFieldEdit {
  return itemEdit(id, (line) => {
    const quantity = next(shoppingQuantityOf(line), line.title);
    return quantity === null ? {} : shoppingQuantityPatch(quantity);
  });
}

/** One − / + step (025 FR-009); nothing where that button is disabled. */
export function quantityStepEdit(id: string, direction: 1 | -1): ItemFieldEdit {
  return quantityEdit(id, (current, title) =>
    stepQuantity(current, direction, findProduct(title)?.lot ?? null),
  );
}

/** Another unit, the number kept as it is (025 FR-005). */
export function quantityUnitEdit(id: string, unit: QuantityUnit): ItemFieldEdit {
  return quantityEdit(id, (current) => ({ ...current, unit }));
}

/** The number as typed (« 1,5 » or « 1.5 »). An empty field is the default (025 US4-2). */
export function quantityNumberEdit(id: string, text: string): ItemFieldEdit | { error: "number" } {
  const parsed = parseNumberInput(text);
  if (parsed.ok) {
    return quantityEdit(id, (current) => ({ ...current, hundredths: parsed.hundredths }));
  }
  if (parsed.reason !== "empty") return { error: "number" };
  return quantityEdit(id, ({ note }) => ({ ...DEFAULT_QUANTITY, note }));
}

/** The précision; null takes it away. The number and the unit stay as they are on the line. */
export function precisionEdit(id: string, note: string | null): ItemFieldEdit {
  return itemEdit(id, () => ({ quantityNote: note }));
}
