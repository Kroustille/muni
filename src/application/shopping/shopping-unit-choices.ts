import type { Item } from "@/domain/item";
import { shoppingQuantityOf, shoppingQuantityStamp } from "@/domain/shopping/item-quantity";
import { unitChoice } from "@/domain/shopping/product-lookup";
import { productNameKey } from "@/domain/shopping/product-name";
import { rememberedUnits } from "@/domain/shopping/unit-memory";
import type { QuantityUnit } from "@/domain/units";

export type ShoppingUnitChoice = {
  putForward: QuantityUnit[];
  others: QuantityUnit[];
  lot: number | null;
};

export type ShoppingUnitChoices = {
  /**
   * The unit chips of a line (025 FR-008, FR-010): the unit other lines of that name last used
   * (deleted ones included), the product's family, then the rest. The line itself is left out of
   * the memory, so its chips do not move while the owner changes its unit.
   */
  unitChoiceFor(item: Item): Promise<ShoppingUnitChoice>;
};

/** `listShopping`: every shopping item, deleted ones included where the store keeps them (D7). */
export function createShoppingUnitChoices(deps: {
  listShopping(): Promise<readonly Item[]>;
}): ShoppingUnitChoices {
  return {
    async unitChoiceFor(item) {
      const others = (await deps.listShopping()).filter((line) => line.id !== item.id);
      const memory = rememberedUnits(
        others.map((line) => ({
          name: line.title,
          quantity: shoppingQuantityOf(line),
          stamp: shoppingQuantityStamp(line),
          createdAt: line.createdAt,
        })),
      );
      return unitChoice({
        name: item.title,
        remembered: memory.get(productNameKey(item.title)) ?? null,
        current: shoppingQuantityOf(item).unit,
      });
    },
  };
}
