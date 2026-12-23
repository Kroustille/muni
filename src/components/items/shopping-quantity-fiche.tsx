"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import {
  quantityNumberEdit,
  quantityStepEdit,
  quantityUnitEdit,
} from "@/application/direct-edit/shopping-edits";
import { useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { QuantityControl } from "@/components/shopping/quantity-control";
import { getShoppingUnitChoices } from "@/composition/client";
import type { Item } from "@/domain/item";
import { shoppingQuantityOf } from "@/domain/shopping/item-quantity";
import { findProduct, unitChoice } from "@/domain/shopping/product-lookup";
import {
  isDefaultQuantity,
  lotsToBuy,
  parseNumberInput,
  type ShoppingQuantity,
} from "@/domain/shopping/quantity";
import { t } from "@/i18n";
import { formatRowQuantityFr } from "@/i18n/format";

/** Whether committing `text` in the number field would leave `q` as it is. */
function numberUnchanged(q: ShoppingQuantity, text: string): boolean {
  const parsed = parseNumberInput(text);
  if (parsed.ok) return parsed.hundredths === q.hundredths;
  return parsed.reason === "empty" && isDefaultQuantity(q);
}

/**
 * « Quantité » of a shopping line (025 US4, FR-025 to FR-027): − , the number field, + and the
 * unit chips, each change saved at once, offline too; the lots under a lot product's count. No
 * toast: the same buttons undo it (028 FR-022). An invalid number shows a calm message and keeps
 * what is stored.
 */
export function ShoppingQuantityFiche({ item }: { item: Item }) {
  const { save } = useDirectEdit();
  const { id } = item;
  const value = shoppingQuantityOf(item);
  const product = useMemo(() => findProduct(item.title), [item.title]);
  const lot = product?.lot ?? null;
  const [units, setUnits] = useState(() =>
    unitChoice({ name: item.title, remembered: null, current: value.unit }),
  );
  const [numberError, setNumberError] = useState<string | undefined>();
  const latest = useRef(item);

  useEffect(() => {
    latest.current = item;
  });

  // The chips are read once per line (with the unit other lines of that name last used), so they
  // stay where they are while the owner changes this line's unit.
  useEffect(() => {
    let cancelled = false;
    void getShoppingUnitChoices()
      .then((choices) => choices.unitChoiceFor(latest.current))
      .then((choice) => {
        if (!cancelled) setUnits(choice);
      });
    return () => {
      cancelled = true;
    };
  }, [item.id, item.title]);

  const lots = lotsToBuy(value, lot);

  return (
    <div className="flex flex-col gap-1.5" data-testid="detail-shopping-quantity">
      <QuantityControl
        value={value}
        units={units}
        lot={lot}
        testId="detail-quantity"
        onChange={(next) => {
          setNumberError(undefined);
          if (next.unit !== value.unit) void save(quantityUnitEdit(id, next.unit), null);
          // A step: taken on the line as it is now, so quick taps all count.
          else if (next.hundredths !== value.hundredths)
            void save(quantityStepEdit(id, next.hundredths > value.hundredths ? 1 : -1), null);
        }}
        numberField={{
          error: numberError,
          onCommit: (text) => {
            const edit = quantityNumberEdit(id, text);
            setNumberError("error" in edit ? t("shopping.quantity.invalid") : undefined);
            if (!("error" in edit) && !numberUnchanged(value, text)) void save(edit, null);
          },
        }}
      />
      {lots !== null ? (
        <p
          className="text-[0.8125rem] font-medium text-sourdine"
          data-testid="detail-quantity-lots"
        >
          {formatRowQuantityFr(value, lot)}
        </p>
      ) : null}
    </div>
  );
}
