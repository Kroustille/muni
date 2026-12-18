import type { Item } from "@/domain/item";
import { shoppingQuantityOf, shoppingQuantityStamp } from "@/domain/shopping/item-quantity";
import type { ShoppingLine } from "@/domain/shopping/shopping-add-decision";
import { rememberedUnits, type UnitMemoryEntry } from "@/domain/shopping/unit-memory";
import type { QuantityUnit } from "@/domain/units";

/**
 * What the add path knows of the shopping list (025 US1, US3): the live lines the add decision
 * reads, and the unit remembered per product name (plan D7).
 */
export type ShoppingAddContext = {
  lines: readonly ShoppingLine[];
  memory: ReadonlyMap<string, QuantityUnit>;
};

/** A live shopping item as the add decision reads it: its quantity by D5, its `checked` stamp. */
export function toShoppingLine(item: Item): ShoppingLine {
  return {
    id: item.id,
    name: item.title,
    checked: item.checked === true,
    createdAt: item.createdAt,
    checkedStamp: item.fieldsUpdatedAt.checked,
    quantity: shoppingQuantityOf(item),
  };
}

/** A shopping item (live or deleted) as the remembered unit reads it (plan D7). */
export function toUnitMemoryEntry(item: Item): UnitMemoryEntry {
  return {
    name: item.title,
    quantity: shoppingQuantityOf(item),
    stamp: shoppingQuantityStamp(item),
    createdAt: item.createdAt,
  };
}

/**
 * The add context from the shopping items, deleted ones included: they feed the memory, so it
 * survives « Vider le panier », and never take part in a merge or a revive.
 */
export function shoppingAddContextOf(items: readonly Item[]): ShoppingAddContext {
  const shopping = items.filter((item) => item.type === "shopping");
  return {
    lines: shopping.filter((item) => item.deletedAt === null).map(toShoppingLine),
    memory: rememberedUnits(shopping.map(toUnitMemoryEntry)),
  };
}
