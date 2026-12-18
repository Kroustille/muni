import { productNameKey } from "./product-name";
import { addQuantities, sameUnit, type ShoppingQuantity } from "./quantity";
import { compareMoments, stampOrCreatedAt } from "./unit-memory";

/** A live shopping line, as the add decision reads it. */
export type ShoppingLine = {
  id: string;
  name: string;
  checked: boolean;
  createdAt: string;
  checkedStamp: string | undefined;
  quantity: ShoppingQuantity;
};

export type ShoppingAddDecision =
  | { kind: "merge"; line: ShoppingLine; next: ShoppingQuantity }
  | { kind: "revive"; line: ShoppingLine; next: ShoppingQuantity }
  | { kind: "create" };

/** A précision's key: « Bio » and « bio » are the same; blank is none (""). */
const noteKey = (note: string | null): string => (note === null ? "" : productNameKey(note));

const createdMs = (line: ShoppingLine): number => {
  const ms = Date.parse(line.createdAt);
  return Number.isNaN(ms) ? 0 : ms;
};

/** Older first (decision 31): `createdAt`, then `id`. */
const olderFirst = (a: ShoppingLine, b: ShoppingLine): number =>
  createdMs(a) - createdMs(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * What one add does to the live shopping lines (025 FR-017–019; decisions 12, 13, 27, 28, 31).
 * The candidates share the add's `productNameKey`.
 *
 * 1. **Merge** into an unchecked candidate with the same unit (the default and a number alone
 *    alike), a compatible précision (equal by key, or one side blank) and a sum within 9999. The
 *    exact précision comes first, then the oldest line. The line keeps its précision, or takes
 *    the add's when it has none.
 * 2. Else **revive** the candidate checked last, with the add's number and unit, keeping its
 *    précision unless the add carries one.
 * 3. Else **create**. Different units or précisions never merge; a sum above 9999 makes a second
 *    line.
 */
export function decideShoppingAdd(
  lines: readonly ShoppingLine[],
  add: { name: string; quantity: ShoppingQuantity },
): ShoppingAddDecision {
  const key = productNameKey(add.name);
  const candidates = lines.filter((line) => productNameKey(line.name) === key);
  const addNote = noteKey(add.quantity.note);

  let merge: { line: ShoppingLine; next: ShoppingQuantity; exact: boolean } | null = null;
  for (const line of candidates) {
    if (line.checked || !sameUnit(line.quantity, add.quantity)) continue;
    const lineNote = noteKey(line.quantity.note);
    if (lineNote !== "" && addNote !== "" && lineNote !== addNote) continue;
    const sum = addQuantities(line.quantity, add.quantity);
    if (sum === null) continue;
    const exact = lineNote === addNote;
    const better =
      merge === null ||
      (exact && !merge.exact) ||
      (exact === merge.exact && olderFirst(line, merge.line) < 0);
    if (better) {
      const note = lineNote !== "" ? line.quantity.note : add.quantity.note;
      merge = { line, next: { hundredths: sum.hundredths, unit: sum.unit, note }, exact };
    }
  }
  if (merge !== null) return { kind: "merge", line: merge.line, next: merge.next };

  let revive: ShoppingLine | null = null;
  for (const line of candidates) {
    if (!line.checked) continue;
    if (revive === null) {
      revive = line;
      continue;
    }
    const order = compareMoments(
      stampOrCreatedAt(line.checkedStamp, line.createdAt),
      stampOrCreatedAt(revive.checkedStamp, revive.createdAt),
    );
    if (order > 0 || (order === 0 && line.id < revive.id)) revive = line;
  }
  if (revive !== null) {
    return {
      kind: "revive",
      line: revive,
      next: {
        hundredths: add.quantity.hundredths,
        unit: add.quantity.unit,
        note: addNote !== "" ? add.quantity.note : revive.quantity.note,
      },
    };
  }

  return { kind: "create" };
}
