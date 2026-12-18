"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { getShoppingQuantityEdits } from "@/composition/client";
import { QuantityControl } from "@/components/shopping/quantity-control";
import { TextField } from "@/components/ui/TextField";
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
 * « Quantité » and « Précision » in a shopping item's read view (025 US4, FR-025–FR-027): − , the
 * number field, + and the unit chips, each change saved at once (offline, one group write); the
 * lots under a lot product's count; the précision saved on blur or Return. An invalid number or
 * a précision over 80 characters shows a calm message and keeps what is stored.
 */
export function ShoppingQuantityFiche({ item }: { item: Item }) {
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
    void getShoppingQuantityEdits()
      .then((edits) => edits.unitChoiceFor(latest.current))
      .then((choice) => {
        if (!cancelled) setUnits(choice);
      });
    return () => {
      cancelled = true;
    };
  }, [item.id, item.title]);

  const lots = lotsToBuy(value, lot);

  return (
    <div className="flex flex-col gap-4" data-testid="detail-shopping-quantity">
      <div className="flex flex-col gap-1.5">
        <QuantityControl
          value={value}
          units={units}
          lot={lot}
          testId="detail-quantity"
          onChange={(next) => {
            setNumberError(undefined);
            void getShoppingQuantityEdits().then((edits) => {
              if (next.unit !== value.unit) return edits.setShoppingUnit(item.id, next.unit);
              if (next.hundredths === value.hundredths) return undefined;
              // A step: taken on the line as it is now, so quick taps all count.
              return edits.stepShoppingQuantity(
                item.id,
                next.hundredths > value.hundredths ? 1 : -1,
              );
            });
          }}
          numberField={{
            error: numberError,
            onCommit: (text) => {
              if (numberUnchanged(value, text)) {
                setNumberError(undefined);
                return;
              }
              void getShoppingQuantityEdits()
                .then((edits) => edits.setShoppingNumber(item.id, text))
                .then((result) =>
                  setNumberError(result.ok ? undefined : t("shopping.quantity.invalid")),
                );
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
      <PrecisionField item={item} stored={value.note} />
    </div>
  );
}

function PrecisionField({ item, stored }: { item: Item; stored: string | null }) {
  const [draft, setDraft] = useState(stored ?? "");
  const [error, setError] = useState<string | undefined>();
  // Text typed but not committed yet: a quantity change landing meanwhile must not replace it.
  const typing = useRef(false);

  useEffect(() => {
    if (!typing.current) setDraft(stored ?? "");
  }, [stored]);

  const commit = () => {
    typing.current = false;
    void getShoppingQuantityEdits()
      .then((edits) => edits.setShoppingPrecision(item.id, draft))
      .then((result) => {
        setError(result.ok ? undefined : t("shopping.precision.tooLong"));
        if (result.ok) setDraft(shoppingQuantityOf(result.item).note ?? "");
      });
  };

  return (
    <TextField
      label={t("shopping.precision.label")}
      placeholder={t("shopping.precision.placeholder")}
      value={draft}
      error={error}
      autoComplete="off"
      enterKeyHint="done"
      data-testid="detail-precision"
      onChange={(event) => {
        typing.current = true;
        setDraft(event.target.value);
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        commit();
      }}
    />
  );
}
