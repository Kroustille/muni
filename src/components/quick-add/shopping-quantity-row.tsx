"use client";

import { useRef, type ReactNode, type RefObject } from "react";

import type { ShoppingAddPreview } from "@/application/shopping/shopping-add";
import { QuantityControl } from "@/components/shopping/quantity-control";
import type { ShoppingQuantity } from "@/domain/shopping/quantity";

import { addLabel, manualVisual, shoppingRowText } from "./quick-add-labels";
import { ResultRow, type ResultRowState } from "./result-row";

/**
 * A quantity the row's − / + or a chip set (025 FR-015). It holds while the text's own reading
 * stays `basis`: editing the name keeps it, a newly read quantity wins and drops it.
 */
export type ShoppingPin = { basis: ShoppingQuantity; quantity: ShoppingQuantity };

const sameQuantity = (a: ShoppingQuantity, b: ShoppingQuantity): boolean =>
  a.hundredths === b.hundredths && a.unit === b.unit && a.note === b.note;

/** The pin, or null once the text reads another quantity than the one it was set on. */
export function livePin(pin: ShoppingPin | null, reading: ShoppingQuantity): ShoppingPin | null {
  return pin !== null && sameQuantity(pin.basis, reading) ? pin : null;
}

/**
 * « Ajouter aux courses » (025 US1, US3): « pommes · 2 kg » with the merge or revive hint, added
 * in one tap. Under « Courses » (`controls`), the − / + and unit chips sit under it, without the
 * number field. A pointer on them leaves the focus in the quick-add field, so Return adds.
 */
export function ShoppingQuantityRow({
  preview,
  controls,
  state,
  onAdd,
  onQuantityChange,
  fieldRef,
  children,
}: {
  preview: ShoppingAddPreview;
  controls: boolean;
  state: ResultRowState;
  onAdd: () => void;
  onQuantityChange: (next: ShoppingQuantity) => void;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  /** The error line, when the add failed. */
  children?: ReactNode;
}) {
  const text = shoppingRowText(preview);
  const byPointer = useRef(false);

  return (
    <ResultRow
      title={text.title}
      meta={text.meta}
      leading={{ kind: "icon", ...manualVisual("shopping") }}
      state={state}
      addLabel={addLabel(text.title)}
      onAdd={onAdd}
      dataAttributes={{ "data-manual": "shopping" }}
    >
      {controls ? (
        <div
          className="pl-[46px]"
          onMouseDown={(event) => {
            // Keep the field focused (and the phone keyboard open), as the chips above do.
            byPointer.current = true;
            event.preventDefault();
          }}
          onClick={() => {
            byPointer.current = false;
          }}
        >
          <QuantityControl
            value={preview.quantity}
            units={preview.units}
            lot={preview.lot}
            onChange={(next) => {
              onQuantityChange(next);
              if (byPointer.current) fieldRef.current?.focus({ preventScroll: true });
              byPointer.current = false;
            }}
            testId="quick-add-quantity"
          />
        </div>
      ) : null}
      {children}
    </ResultRow>
  );
}
