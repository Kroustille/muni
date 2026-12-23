import type { Ingredient } from "./item";
import { UNIT_ALIASES, unitFromAlias } from "./units";

const UNITS = Object.keys(UNIT_ALIASES)
  .sort((a, b) => b.length - a.length)
  .join("|");
/** « 250 », « 1,5 », « 1/2 », « ½ », « 2 à 3 »: a number, never a part of a longer one. */
const NUMBER = String.raw`(?:\d+(?:[.,/]\d+)?|[¼½¾⅓⅔])`;
const LEADING_QUANTITY = new RegExp(
  String.raw`^(${NUMBER}(?:\s?(?:-|à)\s?${NUMBER})?(?:\s?(?:${UNITS})(?=\s))?)\s+(?:de\s+|d['’])?(\D.*)$`,
  "iu",
);

/**
 * An ingredient as a list copied from elsewhere writes it: « 250 g de farine », « 3 œufs », « une
 * pincée de sel ». What isn't clearly a quantity stays in the name, whole.
 */
export function readIngredientLine(text: string): Ingredient {
  const line = text.replace(/\s+/gu, " ").trim();
  const [, quantity, name] = LEADING_QUANTITY.exec(line) ?? [];
  // « 200 g » alone has no name to give.
  return quantity === undefined || name === undefined || unitFromAlias(name) !== null
    ? { quantity: "", name: line }
    : { quantity, name };
}
