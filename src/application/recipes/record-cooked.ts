import { isValidCookedDate } from "@/domain/item-recipe";
import type { Item } from "@/domain/item";
import type { ItemUseCases } from "@/application/items";
import { localTodayDateKey } from "@/application/recap/period";

export type RecordRecipeCookedInput = {
  itemId: string;
  cookedOn?: string;
  timeZone?: string;
};

export type RecordRecipeCookedResult =
  | { ok: true; item: Item }
  | { ok: false; error: "not_found" | "not_recipe" | "invalid_date" | "future_date" };

/** The item use cases a cook is written through. */
export type RecipeCookedItems = Pick<ItemUseCases, "getItem" | "updateItem">;

/**
 * Adds a cook to a recipe through the item use cases, so it is stamped by the device's clock
 * like every other item write and announced to sync. Cooks are only ever added: the merge keeps
 * the cooks of every device (union of `cooked_dates`).
 */
export async function recordRecipeCooked(
  items: RecipeCookedItems,
  input: RecordRecipeCookedInput,
): Promise<RecordRecipeCookedResult> {
  const item = await items.getItem(input.itemId);
  if (item == null) return { ok: false, error: "not_found" };
  if (item.type !== "recipe" || item.deletedAt != null) return { ok: false, error: "not_recipe" };

  const timeZone = input.timeZone ?? "Europe/Paris";
  const cookedOn = input.cookedOn ?? localTodayDateKey(timeZone);
  if (!isValidCookedDate(cookedOn)) return { ok: false, error: "invalid_date" };
  const today = localTodayDateKey(timeZone);
  if (cookedOn > today) return { ok: false, error: "future_date" };

  const existing = item.cookedDates ?? [];
  if (existing.includes(cookedOn)) {
    return { ok: true, item };
  }

  const updated = await items.updateItem(item.id, { cookedDates: [...existing, cookedOn] });
  return { ok: true, item: updated };
}
