import type { Item } from "@/domain/item";
import type { GroceryProduct } from "@/domain/shopping/grocery-catalog";
import { shoppingQuantityOf } from "@/domain/shopping/item-quantity";
import { t } from "@/i18n";
import { formatRowQuantityFr, spokenQuantityFr } from "@/i18n/format";

export type ShoppingRowView = {
  /** At the right of the row (FR-021, FR-022); null at the default. */
  quantity: string | null;
  /** The meta line under the name (FR-023). */
  precision: string | null;
  /** The row link's name when it says more than the title (FR-024). */
  linkLabel: string | undefined;
};

/**
 * What a shopping row shows (025 US2): the quantity at its right (the lots on a lot product), the
 * précision under the name, and the link named « Pommes, quantité : 2 kilogrammes, bio ». At the
 * default the link keeps the title alone.
 */
export function shoppingRowView(item: Item, product: GroceryProduct | null): ShoppingRowView {
  const q = shoppingQuantityOf(item);
  const spoken = spokenQuantityFr(q, product);
  let linkLabel: string | undefined;
  if (spoken !== null) {
    linkLabel = q.note
      ? t("shopping.row.labelWithPrecision", {
          title: item.title,
          quantity: spoken,
          precision: q.note,
        })
      : t("shopping.row.label", { title: item.title, quantity: spoken });
  }
  return {
    quantity: formatRowQuantityFr(q, product?.lot ?? null),
    precision: q.note,
    linkLabel,
  };
}
