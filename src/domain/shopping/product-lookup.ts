import { ALL_UNITS_ORDER, FAMILY_UNITS, type QuantityUnit } from "../units";
import { GROCERY_PRODUCTS, type GroceryProduct } from "./grocery-catalog";
import { productNameTokens } from "./product-name";

type IndexEntry = { tokens: readonly string[]; product: GroceryProduct };

/** Every form's tokens, grouped by their first token, longest first. Built once, at load. */
const INDEX: ReadonlyMap<string, readonly IndexEntry[]> = (() => {
  const index = new Map<string, IndexEntry[]>();
  for (const product of GROCERY_PRODUCTS) {
    for (const form of product.forms) {
      const tokens = productNameTokens(form);
      if (tokens.length === 0) continue;
      const entries = index.get(tokens[0]) ?? [];
      entries.push({ tokens, product });
      index.set(tokens[0], entries);
    }
  }
  for (const entries of index.values()) entries.sort((a, b) => b.tokens.length - a.tokens.length);
  return index;
})();

function matchesAt(tokens: readonly string[], start: number, form: readonly string[]): boolean {
  if (start + form.length > tokens.length) return false;
  return form.every((token, offset) => tokens[start + offset] === token);
}

/**
 * The catalog product a name stands for (025 FR-008), case, accents and plural ignored. The match
 * that starts earliest wins, then the longest at that start: « lait d'avoine » is « lait »,
 * « tarte aux pommes » is « tarte » and « pomme de terre » beats « pomme ». Null when unknown.
 */
export function findProduct(name: string): GroceryProduct | null {
  const tokens = productNameTokens(name);
  for (let start = 0; start < tokens.length; start++) {
    for (const entry of INDEX.get(tokens[start]) ?? []) {
      if (matchesAt(tokens, start, entry.tokens)) return entry.product;
    }
  }
  return null;
}

/**
 * The unit chips for a name (FR-008, FR-010, FR-011), the same everywhere: the remembered unit,
 * then the product family's units, with the rest behind « Autre unité ». An unknown product puts
 * every unit forward, number alone first. The current unit is always put forward.
 */
export function unitChoice(input: {
  name: string;
  remembered: QuantityUnit | null;
  current: QuantityUnit | null;
}): { putForward: QuantityUnit[]; others: QuantityUnit[]; lot: number | null } {
  const product = findProduct(input.name);
  const family = product ? FAMILY_UNITS[product.family] : ALL_UNITS_ORDER;
  const putForward: QuantityUnit[] = [];
  for (const unit of [input.remembered, ...family, input.current]) {
    if (unit !== null && !putForward.includes(unit)) putForward.push(unit);
  }
  const others = ALL_UNITS_ORDER.filter((unit) => !putForward.includes(unit));
  return { putForward, others, lot: product?.lot ?? null };
}
