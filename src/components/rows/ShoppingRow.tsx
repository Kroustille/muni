"use client";

import { useMemo } from "react";
import { ListRow, type RowBehavior } from "@/components/rows/ListRow";
import type { Item } from "@/domain/item";
import { findProduct } from "@/domain/shopping/product-lookup";
import { shoppingRowView } from "./shopping-row-model";

export type ShoppingRowProps = {
  item: Item & { type: "shopping" };
  onCheckedChange: (checked: boolean) => void;
  behavior: RowBehavior;
};

/**
 * Article de courses (025 US2): the check box leads the row, the quantity sits at its right in a
 * column aligned across rows (tabular figures, never cut), the précision is the meta line. The
 * link's name says the quantity in words; the visible quantity and précision are then hidden from
 * screen readers so they are not read twice.
 */
export function ShoppingRow({ item, onCheckedChange, behavior }: ShoppingRowProps) {
  const product = useMemo(() => findProduct(item.title), [item.title]);
  const view = shoppingRowView(item, product);
  const spokenInLink = view.linkLabel !== undefined && !behavior.selection;
  const tone = item.checked ? "text-sourdine" : "text-encre";
  const leading = behavior.selection ? null : (
    // The whole 44 px square toggles the box (a label), not only its 20 px; in px, so large
    // text (rem) leaves that room to the name.
    <label className="relative z-10 flex size-[44px] shrink-0 cursor-pointer items-center justify-center">
      <input
        type="checkbox"
        className="size-5"
        aria-label={item.title}
        checked={item.checked}
        onChange={(event) => onCheckedChange(event.target.checked)}
      />
    </label>
  );
  return (
    <ListRow
      {...behavior}
      itemId={item.id}
      title={item.title}
      linkLabel={view.linkLabel}
      titleClassName={item.checked ? "text-sourdine line-through" : ""}
      meta={
        view.quantity || view.precision ? (
          <>
            {view.quantity ? (
              // A narrow row (320 px at 200 % text, the list being a size container): the
              // quantity leaves the right edge, where it would squeeze the name to a letter per
              // line, for its own line under the name, whole.
              <span
                aria-hidden={spokenInLink ? true : undefined}
                data-testid="shopping-row-quantity-under"
                className={`hidden text-[0.9375rem] font-semibold whitespace-normal tabular-nums @max-[14rem]:block ${tone}`}
              >
                {view.quantity}
              </span>
            ) : null}
            {view.precision ? (
              <span aria-hidden={spokenInLink ? true : undefined}>{view.precision}</span>
            ) : null}
          </>
        ) : undefined
      }
      trailing={
        view.quantity ? (
          <span
            aria-hidden={spokenInLink ? true : undefined}
            data-testid="shopping-row-quantity"
            className={`block pr-3 pl-1 text-right text-[0.9375rem] font-semibold whitespace-nowrap tabular-nums @max-[14rem]:hidden ${tone}`}
          >
            {view.quantity}
          </span>
        ) : undefined
      }
      leading={leading}
    />
  );
}
