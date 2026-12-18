import { UNIT_STEP_HUNDREDTHS, type QuantityUnit } from "../units";

/**
 * A shopping line's quantity (025 FR-001): a number in integer hundredths, so every sum is exact
 * (FR-006), a unit, and an optional précision. 1 number alone (`piece`) is the default, which a
 * line without a quantity counts as.
 */
export type ShoppingQuantity = { hundredths: number; unit: QuantityUnit; note: string | null };

export const DEFAULT_QUANTITY: ShoppingQuantity = { hundredths: 100, unit: "piece", note: null };

/** 9999, the largest number (FR-003). */
export const QUANTITY_MAX_HUNDREDTHS = 999_900;

/** The précision's input bound (FR-001). */
export const PRECISION_MAX_LENGTH = 80;

/** 1 number alone: the line shows no quantity. The précision does not count. */
export function isDefaultQuantity(q: ShoppingQuantity): boolean {
  return q.hundredths === 100 && q.unit === "piece";
}

/** The default and a number alone share a unit (spec decision 28). */
export function sameUnit(a: ShoppingQuantity, b: ShoppingQuantity): boolean {
  return a.unit === b.unit;
}

const inBounds = (hundredths: number) => hundredths > 0 && hundredths <= QUANTITY_MAX_HUNDREDTHS;

/**
 * The exact sum of two quantities of the same unit, keeping the first précision (or the second
 * one when the first has none). Null when the units differ (nothing converts, FR-005) or when the
 * sum goes above 9999.
 */
export function addQuantities(a: ShoppingQuantity, b: ShoppingQuantity): ShoppingQuantity | null {
  if (!sameUnit(a, b)) return null;
  const hundredths = a.hundredths + b.hundredths;
  if (!inBounds(hundredths)) return null;
  return { hundredths, unit: a.unit, note: a.note ?? b.note };
}

/**
 * One − / + step (FR-009). On a lot product counted by the piece, + goes to the next multiple of
 * the lot and − to the previous one, never below the lot (decision 24). Null means that button is
 * disabled: the result would be 0 or less, below the lot, or above 9999.
 */
export function stepQuantity(
  q: ShoppingQuantity,
  direction: 1 | -1,
  lot: number | null,
): ShoppingQuantity | null {
  let hundredths: number;
  if (lot !== null && q.unit === "piece") {
    const lotHundredths = lot * 100;
    hundredths =
      direction === 1
        ? (Math.floor(q.hundredths / lotHundredths) + 1) * lotHundredths
        : (Math.ceil(q.hundredths / lotHundredths) - 1) * lotHundredths;
    if (hundredths < lotHundredths) return null;
  } else {
    hundredths = q.hundredths + direction * UNIT_STEP_HUNDREDTHS[q.unit];
  }
  return inBounds(hundredths) ? { ...q, hundredths } : null;
}

/** « 1,5 », « 0,25 », « 500 »: a decimal comma, no trailing zeros, no grouping. */
export function decimalText(hundredths: number): string {
  const whole = Math.floor(hundredths / 100);
  const fraction = hundredths % 100;
  if (fraction === 0) return String(whole);
  return `${whole},${String(fraction).padStart(2, "0").replace(/0$/, "")}`;
}

export type NumberInputResult =
  | { ok: true; hundredths: number }
  | { ok: false; reason: "empty" | "invalid" | "range" | "decimals" };

/** Digits grouped by thousands, as the app writes them (« 1 500 »), or plain digits. */
const NUMBER_INPUT = /^(\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d*)(?:[.,](\d+))?$/u;

/**
 * Reads a typed number (FR-003): « , » or « . » as the decimal mark, more than 0, at most 9999,
 * at most 2 decimals. Fractions and units are not numbers.
 */
export function parseNumberInput(text: string): NumberInputResult {
  const trimmed = text.trim();
  if (trimmed === "") return { ok: false, reason: "empty" };
  const match = NUMBER_INPUT.exec(trimmed);
  if (!match) return { ok: false, reason: "invalid" };
  const whole = match[1].replace(/\D/gu, "");
  const decimals = match[2] ?? "";
  if (whole === "" && decimals === "") return { ok: false, reason: "invalid" };
  if (decimals.length > 2) return { ok: false, reason: "decimals" };
  const significant = whole.replace(/^0+/u, "");
  if (significant.length > 4) return { ok: false, reason: "range" };
  const hundredths = Number(significant || "0") * 100 + Number(decimals.padEnd(2, "0"));
  return inBounds(hundredths) ? { ok: true, hundredths } : { ok: false, reason: "range" };
}

/**
 * How many lots to buy (decision 19): `ceil(count / lot)` for a number alone above 1 on a lot
 * product (7 eggs → 2 boxes of 6), else null. The default and a unit show no lots.
 */
export function lotsToBuy(q: ShoppingQuantity, lot: number | null): number | null {
  if (lot === null || q.unit !== "piece" || q.hundredths <= 100) return null;
  return Math.ceil(q.hundredths / (lot * 100));
}
