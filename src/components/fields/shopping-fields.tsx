"use client";

import { useState } from "react";
import type { CreateItemExtra } from "@/application/items";
import { QuantityControl } from "@/components/shopping/quantity-control";
import { TextField } from "@/components/ui/TextField";
import { shoppingQuantityPatch } from "@/domain/shopping/item-quantity";
import { findProduct, unitChoice } from "@/domain/shopping/product-lookup";
import {
  DEFAULT_QUANTITY,
  decimalText,
  parseNumberInput,
  type ShoppingQuantity,
} from "@/domain/shopping/quantity";
import type { QuantityUnit } from "@/domain/units";
import { t } from "@/i18n";

/** 025: the form holds the quantity as the number's text (always valid), its unit and précision. */
export type ShoppingFieldValues = {
  title: string;
  amount: string;
  unit: QuantityUnit;
  note: string;
};

export const emptyShoppingFieldValues = (): ShoppingFieldValues => ({
  title: "",
  amount: decimalText(DEFAULT_QUANTITY.hundredths),
  unit: DEFAULT_QUANTITY.unit,
  note: "",
});

/** The quantity the form's values hold (the default where the number does not read). */
export function shoppingQuantityFromValues(values: ShoppingFieldValues): ShoppingQuantity {
  const parsed = parseNumberInput(values.amount);
  return parsed.ok
    ? { hundredths: parsed.hundredths, unit: values.unit, note: values.note.trim() || null }
    : { ...DEFAULT_QUANTITY, note: values.note.trim() || null };
}

export function shoppingFieldValuesToExtra(values: ShoppingFieldValues): CreateItemExtra {
  return shoppingQuantityPatch(shoppingQuantityFromValues(values));
}

export type ShoppingFieldsProps = {
  values: ShoppingFieldValues;
  onChange: (values: ShoppingFieldValues) => void;
  titleError?: string;
  precisionError?: string;
};

/**
 * Name, « Quantité » (− , the number, +, the unit chips) and « Précision » (025 FR-025). An
 * invalid number shows a calm message and keeps the last good one.
 */
export function ShoppingFields({
  values,
  onChange,
  titleError,
  precisionError,
}: ShoppingFieldsProps) {
  const quantity = shoppingQuantityFromValues(values);
  const lot = findProduct(values.title)?.lot ?? null;
  // Read once, so the chips stay where they are while the unit changes.
  const [units] = useState(() =>
    unitChoice({ name: values.title, remembered: null, current: values.unit }),
  );
  const [numberError, setNumberError] = useState<string | undefined>();

  return (
    <div className="flex flex-col gap-4">
      <TextField
        label={t("field.name")}
        value={values.title}
        onChange={(event) => onChange({ ...values, title: event.target.value })}
        error={titleError}
        autoComplete="off"
      />
      <QuantityControl
        value={quantity}
        units={units}
        lot={lot}
        testId="shopping-form-quantity"
        onChange={(next) => {
          setNumberError(undefined);
          onChange({ ...values, amount: decimalText(next.hundredths), unit: next.unit });
        }}
        numberField={{
          error: numberError,
          onCommit: (text) => {
            const parsed = parseNumberInput(text);
            if (parsed.ok) {
              setNumberError(undefined);
              onChange({ ...values, amount: decimalText(parsed.hundredths) });
            } else if (parsed.reason === "empty") {
              setNumberError(undefined);
              onChange({
                ...values,
                amount: decimalText(DEFAULT_QUANTITY.hundredths),
                unit: DEFAULT_QUANTITY.unit,
              });
            } else {
              setNumberError(t("shopping.quantity.invalid"));
            }
          },
        }}
      />
      <TextField
        label={t("shopping.precision.label")}
        placeholder={t("shopping.precision.placeholder")}
        value={values.note}
        onChange={(event) => onChange({ ...values, note: event.target.value })}
        error={precisionError}
        autoComplete="off"
      />
    </div>
  );
}
