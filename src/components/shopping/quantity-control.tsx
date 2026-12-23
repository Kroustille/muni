"use client";

import { ChevronDown, Minus, Plus } from "lucide-react";
import { useEffect, useId, useRef, useState, type Ref } from "react";

import { ChoiceChip } from "@/components/ui/Chip";
import { IconButton } from "@/components/ui/IconButton";
import { choiceChipClasses } from "@/components/ui/chip-styles";
import { fieldClasses, fieldLabelClasses } from "@/components/ui/field-styles";
import { decimalText, stepQuantity, type ShoppingQuantity } from "@/domain/shopping/quantity";
import type { QuantityUnit } from "@/domain/units";
import { t } from "@/i18n";
import { formatQuantityFr, stepLabelFr, unitChipLabel } from "@/i18n/format";

import {
  quantityAnnouncementFr,
  shownUnits,
  type QuantityUnitChoice,
} from "./quantity-control-logic";

export type QuantityControlProps = {
  value: ShoppingQuantity;
  /** From `unitChoice`: the put-forward units first, the rest behind « Autre unité ». */
  units: QuantityUnitChoice;
  /** The product's lot (eggs: 6): − / + go from lot to lot on a number alone. */
  lot: number | null;
  /** A − / + step or a unit chip; the précision rides along unchanged. */
  onChange(next: ShoppingQuantity): void;
  /**
   * Fiche only: the typed number field between − and +; quick add shows the value as text.
   * `onCommit` gets the raw text on every blur and Return (read it with `parseNumberInput`, and
   * skip the save when it equals the value); `error` is the calm message to show under it.
   */
  numberField?: { onCommit(text: string): void; error?: string };
  testId?: string;
};

/**
 * « Quantité » (025 FR-025, FR-026): − , the number (a field in the fiche, text in quick add),
 * +, then the unit chips, put-forward first, and « Autre unité » to reveal the rest in place.
 * Every change is announced. Steps follow FR-009; changing the unit keeps the number.
 */
export function QuantityControl({
  value,
  units,
  lot,
  onChange,
  numberField,
  testId = "quantity-control",
}: QuantityControlProps) {
  const [expanded, setExpanded] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const fieldId = useId();
  const groupRef = useRef<HTMLDivElement>(null);
  const revealing = useRef(false);

  const stored = decimalText(value.hundredths);
  const [draft, setDraft] = useState(stored);
  // Digits typed but not committed yet: a change landing meanwhile (a + tapped just before, a
  // sync) must not replace them, or Return would commit the stale number and lose the typed one.
  const typing = useRef(false);

  useEffect(() => {
    if (!typing.current) setDraft(stored);
  }, [stored]);

  useEffect(() => {
    // « Autre unité » leaves the page once open: hand focus to the first revealed chip.
    if (!expanded || !revealing.current) return;
    revealing.current = false;
    groupRef.current?.querySelector<HTMLElement>("[data-revealed]")?.focus();
  }, [expanded]);

  return (
    <QuantityControlView
      value={value}
      units={units}
      lot={lot}
      onChange={(next) => {
        setAnnouncement(quantityAnnouncementFr(next));
        onChange(next);
      }}
      expanded={expanded}
      onExpand={() => {
        revealing.current = true;
        setExpanded(true);
      }}
      announcement={announcement}
      numberField={
        numberField && {
          draft,
          error: numberField.error,
          onDraft: (text) => {
            typing.current = true;
            setDraft(text);
          },
          onCommit: (text) => {
            typing.current = false;
            numberField.onCommit(text);
          },
        }
      }
      testId={testId}
      fieldId={fieldId}
      groupRef={groupRef}
    />
  );
}

export type QuantityControlViewProps = Omit<QuantityControlProps, "numberField" | "testId"> & {
  expanded: boolean;
  onExpand(): void;
  announcement: string;
  numberField?: {
    draft: string;
    onDraft(text: string): void;
    onCommit(text: string): void;
    error?: string;
  };
  testId: string;
  fieldId: string;
  groupRef?: Ref<HTMLDivElement>;
};

/** The control's markup, without state (QuantityControl holds it); exported for its test. */
export function QuantityControlView({
  value,
  units,
  lot,
  onChange,
  expanded,
  onExpand,
  announcement,
  numberField,
  testId,
  fieldId,
  groupRef,
}: QuantityControlViewProps) {
  const less = stepQuantity(value, -1, lot);
  const more = stepQuantity(value, 1, lot);
  const { chips, more: hasOthers } = shownUnits(units, value.unit, expanded);
  const errorId = `${fieldId}-error`;
  const firstRevealed = expanded
    ? chips.find((unit) => !units.putForward.includes(unit))
    : undefined;
  const pickUnit = (unit: QuantityUnit) => {
    if (unit !== value.unit) onChange({ ...value, unit });
  };

  return (
    <div className="flex flex-col gap-3" data-testid={testId}>
      {numberField ? (
        <label htmlFor={fieldId} className={fieldLabelClasses()}>
          {t("shopping.quantity.label")}
        </label>
      ) : null}
      {/* Wraps under large system text (200 %) rather than pushing « + » off screen. */}
      <div
        className="flex flex-wrap items-center gap-2"
        data-testid={`${testId}-steps`}
        {...(numberField ? { "data-field": "quantity", "data-pattern": "number" } : {})}
      >
        <IconButton
          label={stepLabelFr(value, -1, lot)}
          icon={<Minus className="size-5" strokeWidth={2} />}
          variant="secondary"
          disabled={less === null}
          onClick={() => {
            if (less) onChange(less);
          }}
          data-testid={`${testId}-less`}
        />
        {numberField ? (
          <input
            id={fieldId}
            inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
            value={numberField.draft}
            aria-invalid={numberField.error ? true : undefined}
            aria-describedby={numberField.error ? errorId : undefined}
            onChange={(event) => numberField.onDraft(event.target.value)}
            onBlur={() => numberField.onCommit(numberField.draft)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              numberField.onCommit(numberField.draft);
            }}
            className={fieldClasses({
              invalid: Boolean(numberField.error),
              className: "w-24 text-center tabular-nums",
            })}
            data-testid={`${testId}-number`}
          />
        ) : (
          <span
            className="min-w-12 px-1 text-center text-[0.9375rem] font-semibold whitespace-nowrap tabular-nums"
            data-testid={`${testId}-value`}
          >
            {formatQuantityFr(value) ?? decimalText(value.hundredths)}
          </span>
        )}
        <IconButton
          label={stepLabelFr(value, 1, lot)}
          icon={<Plus className="size-5" strokeWidth={2} />}
          variant="secondary"
          disabled={more === null}
          onClick={() => {
            if (more) onChange(more);
          }}
          data-testid={`${testId}-more`}
        />
      </div>
      {numberField?.error ? (
        <p id={errorId} role="alert" className="text-sm text-erreur">
          {numberField.error}
        </p>
      ) : null}
      <div
        ref={groupRef}
        role="group"
        aria-label={t("shopping.unit.label")}
        className="flex flex-wrap gap-2"
        data-testid={`${testId}-units`}
        {...(numberField ? { "data-field": "unit", "data-pattern": "choice" } : {})}
      >
        {chips.map((unit) => (
          <ChoiceChip
            key={unit}
            selected={unit === value.unit}
            onClick={() => pickUnit(unit)}
            // « L » or « cl » alone would make a chip narrower than the 44 px target.
            className="min-w-11 justify-center"
            data-revealed={unit === firstRevealed ? "" : undefined}
            data-testid={`${testId}-unit-${unit}`}
          >
            {unitChipLabel(unit)}
          </ChoiceChip>
        ))}
        {hasOthers ? (
          <button
            type="button"
            aria-expanded={false}
            onClick={onExpand}
            className={choiceChipClasses(false)}
            data-testid={`${testId}-other`}
          >
            {t("shopping.unit.other")}
            <ChevronDown aria-hidden className="size-4" strokeWidth={2} />
          </button>
        ) : null}
      </div>
      <p role="status" className="sr-only" data-testid={`${testId}-status`}>
        {announcement}
      </p>
    </div>
  );
}
