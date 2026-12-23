import type { Ingredient, Item } from "@/domain/item";
import { withinTextBudget } from "@/domain/item-limits";

import { applyLineChange, type LineChange } from "./line-change";
import type { FieldEdit } from "./types";
import { itemEdit, type ItemFieldEdit } from "./work-edits";

/** What a recipe's page writes (028 T2872), as the form it replaces stored it (SC-010). */

const orNull = <T>(lines: T[]): T[] | null => (lines.length === 0 ? null : lines);

/** « 250 g » and « farine »; null when both are blank. */
export function ingredientOf([quantity = "", name = ""]: readonly string[]): Ingredient | null {
  const line = { quantity: quantity.trim(), name: name.trim() };
  return line.quantity === "" && line.name === "" ? null : line;
}

export const stepOf = ([step = ""]: readonly string[]): string | null => step.trim() || null;

export function ingredientsEdit(id: string, change: LineChange<Ingredient>): ItemFieldEdit {
  return itemEdit(id, ({ ingredients }) => ({
    ingredients: orNull(applyLineChange(ingredients ?? [], change)),
  }));
}

export function stepsEdit(id: string, change: LineChange<string>): ItemFieldEdit {
  return itemEdit(id, ({ steps }) => ({ steps: orNull(applyLineChange(steps ?? [], change)) }));
}

/** The lines of a recipe share one limit. */
export function linesFit(
  lines: readonly (string | Ingredient)[] | null,
  change: LineChange<string | Ingredient>,
): boolean {
  return withinTextBudget(applyLineChange(lines ?? [], change));
}

type EditOf<K extends FieldEdit["owner"]["kind"]> = Extract<FieldEdit, { owner: { kind: K } }>;
/** The recipe's ouvrage and page. */
export type OnRecipe = EditOf<"recipe_source">;
/** What the ouvrage gives to all its recipes. */
export type OnCookbook = EditOf<"cookbook">;
/** Every change of the sheet « Ouvrage source ». */
export type RecipeSourceEdit = OnRecipe | OnCookbook;

const source = (id: string, change: OnRecipe["change"]): OnRecipe => ({
  owner: { kind: "recipe_source", id },
  change,
});
const typed = (text: string): string | null => text.trim() || null;

/** Another ouvrage keeps the page, as the form did. */
export const pickCookbookEdit = (id: string, cookbookId: string): OnRecipe =>
  source(id, () => ({ cookbookId }));

export const createCookbookEdit = (id: string, title: string): OnRecipe =>
  source(id, () => ({ cookbookId: null, pendingCookbookTitle: title }));

/** No page without an ouvrage (FR-016). */
export const removeCookbookEdit = (id: string): OnRecipe =>
  source(id, () => ({ cookbookId: null, sourcePage: null }));

export const sourcePageEdit = (id: string, page: string): OnRecipe =>
  source(id, ({ cookbookId }) => (cookbookId === null ? {} : { sourcePage: typed(page) }));

/** The author or the ISBN: one field at a time, on the ouvrage (FR-020). */
export const cookbookEdit = (
  cookbookId: string,
  field: "author" | "isbn",
  value: string,
): OnCookbook => ({
  owner: { kind: "cookbook", id: cookbookId },
  change: () => ({ [field]: typed(value) }),
});

export const hasSource = ({ cookbookId }: Pick<Item, "cookbookId">): boolean => cookbookId !== null;
