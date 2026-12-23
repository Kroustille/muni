import { compareHlc } from "../clock";
import type { Item, ItemPatch } from "../item";
import { DEFAULT_QUANTITY, isDefaultQuantity, type ShoppingQuantity } from "./quantity";
import { legacyQuantityText, readLegacyQuantity } from "./quantity-text";

/*
 * 025 (plan § Item fields): a shopping line's quantity lives in two places. The structured fields
 * (`quantityHundredths`, `quantityUnit`, `quantityNote`) are written by 025 with the legacy
 * `quantity` text in step (D4); a build before 025 writes only the text. Each side carries its
 * own stamp, and the side written last holds the quantity (D5).
 */

export type ShoppingQuantityPatch = Pick<
  ItemPatch,
  "quantityHundredths" | "quantityUnit" | "quantityNote" | "quantity"
>;

/** True when stamp `a` is at least as late as `b` (a malformed stamp counts as late). */
function notOlder(a: string, b: string): boolean {
  try {
    return compareHlc(a, b) >= 0;
  } catch {
    return true;
  }
}

function hasStructuredValue(item: Item): boolean {
  return (item.quantityHundredths ?? null) !== null || (item.quantityNote ?? null) !== null;
}

/**
 * Whether D5 reads the structured fields: their group stamp exists and is not older than the text's
 * (a 025 write stamps both alike), or the text has no stamp. A line without any stamp (never
 * synced, built in memory) reads its structured values when it holds some.
 */
function readsStructured(item: Item): boolean {
  const group = item.fieldsUpdatedAt.quantityHundredths;
  const text = item.fieldsUpdatedAt.quantity;
  if (group === undefined) return text === undefined && hasStructuredValue(item);
  return text === undefined || notOlder(group, text);
}

/**
 * The quantity of a shopping line (plan D5): the structured fields when they were written last,
 * else the pre-025 text read by `readLegacyQuantity`, so an older build's later text edit wins as
 * a whole (FR-028, US5-3).
 */
export function shoppingQuantityOf(item: Item): ShoppingQuantity {
  if (!readsStructured(item)) return readLegacyQuantity(item.quantity);
  const hundredths = item.quantityHundredths ?? null;
  const unit = item.quantityUnit ?? null;
  const note = item.quantityNote ?? null;
  if (hundredths === null || unit === null) return { ...DEFAULT_QUANTITY, note };
  return { hundredths, unit, note };
}

/** A shopping line with its four quantity fields as D5 reads them; any other item as it is. */
export function withQuantityAsRead(item: Item): Item {
  return item.type === "shopping"
    ? { ...item, ...shoppingQuantityPatch(shoppingQuantityOf(item)) }
    : item;
}

/**
 * The number and the unit of `line`, both, when `changed` names one of them: written alone over a
 * line that is back to the default, one would lack the other.
 */
export function numberWithUnit(line: Item, changed: object): Partial<Item> {
  if (line.type !== "shopping") return {};
  if (!("quantityHundredths" in changed) && !("quantityUnit" in changed)) return {};
  return { quantityHundredths: line.quantityHundredths, quantityUnit: line.quantityUnit };
}

/** The stamp of the side `shoppingQuantityOf` read (plan D7: the remembered unit's order). */
export function shoppingQuantityStamp(item: Item): string | undefined {
  return readsStructured(item)
    ? item.fieldsUpdatedAt.quantityHundredths
    : item.fieldsUpdatedAt.quantity;
}

/**
 * The four fields every 025 write sets (plan D2, D4): the default as both null, the précision
 * trimmed (a blank one is none), and the legacy text in step.
 */
export function shoppingQuantityPatch(q: ShoppingQuantity): ShoppingQuantityPatch {
  const note = q.note?.trim() || null;
  const atDefault = isDefaultQuantity(q);
  return {
    quantityHundredths: atDefault ? null : q.hundredths,
    quantityUnit: atDefault ? null : q.unit,
    quantityNote: note,
    quantity: legacyQuantityText({ ...q, note }),
  };
}

/**
 * The whole group a write of some of its fields stands for (plan D3, D4), so the four always
 * agree. When a structured field is written, the others not named keep the line's quantity
 * (`shoppingQuantityOf`) and the text follows them. When only the text is written (a caller
 * from before 025), the structured fields follow the text.
 */
export function completeShoppingQuantityPatch(
  current: Item | null,
  fields: ShoppingQuantityPatch,
): ShoppingQuantityPatch {
  const named = (key: keyof ShoppingQuantityPatch) => fields[key] !== undefined;
  if (!named("quantityHundredths") && !named("quantityUnit") && !named("quantityNote")) {
    if (!named("quantity")) return {};
    return { ...shoppingQuantityPatch(readLegacyQuantity(fields.quantity ?? null)), ...fields };
  }
  const base = shoppingQuantityPatch(
    current === null ? DEFAULT_QUANTITY : shoppingQuantityOf(current),
  );
  const hundredths = (named("quantityHundredths") ? fields : base).quantityHundredths ?? null;
  const unit = (named("quantityUnit") ? fields : base).quantityUnit ?? null;
  const note = (named("quantityNote") ? fields : base).quantityNote ?? null;
  const structured = { quantityHundredths: hundredths, quantityUnit: unit, quantityNote: note };
  if (hundredths !== null && unit !== null) {
    return { ...structured, quantity: legacyQuantityText({ hundredths, unit, note }) };
  }
  if (hundredths === null && unit === null) {
    return { ...structured, quantity: legacyQuantityText({ ...DEFAULT_QUANTITY, note }) };
  }
  // One without the other: the item schema refuses the write.
  return structured;
}

/** The quantity a group's values hold, or null when the number and the unit are not both set or both null. */
function quantityOfGroup(fields: ShoppingQuantityPatch): ShoppingQuantity | null {
  const hundredths = fields.quantityHundredths ?? null;
  const unit = fields.quantityUnit ?? null;
  const note = fields.quantityNote ?? null;
  if (hundredths !== null && unit !== null) return { hundredths, unit, note };
  if (hundredths === null && unit === null) return { ...DEFAULT_QUANTITY, note };
  return null;
}

/**
 * Whether writing the group's values `whole` (from `completeShoppingQuantityPatch`) changes the
 * quantity `current` holds as D5 reads it. A same quantity in another spelling of the text
 * (« 500 g », « 500 G ») is no change, so it is neither written nor stamped.
 */
export function shoppingQuantityChanges(current: Item, whole: ShoppingQuantityPatch): boolean {
  const next = quantityOfGroup(whole);
  if (next === null) return true;
  const held = shoppingQuantityOf(current);
  return next.hundredths !== held.hundredths || next.unit !== held.unit || next.note !== held.note;
}
