"use client";

import { ListRow, type RowBehavior } from "@/components/rows/ListRow";
import type { Item } from "@/domain/item";
import { t } from "@/i18n";

export type ShoppingRowProps = {
  item: Item & { type: "shopping" };
  onCheckedChange: (checked: boolean) => void;
  behavior: RowBehavior;
};

/** Article de courses: the check box leads the row, the quantity is the meta line. */
export function ShoppingRow({ item, onCheckedChange, behavior }: ShoppingRowProps) {
  const leading = behavior.selection ? null : (
    <span className="relative z-10 flex size-11 shrink-0 items-center justify-center">
      <input
        type="checkbox"
        className="size-5"
        aria-label={item.title}
        checked={item.checked}
        onChange={(event) => onCheckedChange(event.target.checked)}
      />
    </span>
  );
  return (
    <ListRow
      {...behavior}
      itemId={item.id}
      title={item.title}
      titleClassName={item.checked ? "text-sourdine line-through" : ""}
      meta={
        item.quantity ? (
          <>
            <span className="sr-only">{t("field.quantity")} : </span>
            {item.quantity}
          </>
        ) : undefined
      }
      leading={leading}
    />
  );
}
