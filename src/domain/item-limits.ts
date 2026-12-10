import { z } from "zod";

/**
 * Generous caps on item text, so one row can neither bloat IndexedDB, the sync payloads nor
 * the server (a title is a line; free text, steps or a list of names is a long page).
 */
export const ITEM_TITLE_MAX_LENGTH = 500;
export const ITEM_TEXT_MAX_LENGTH = 50_000;

/** Optional free text (notes, synopsis, author…). */
export const itemTextSchema = z.string().max(ITEM_TEXT_MAX_LENGTH).nullable();

type TextList = readonly (string | { quantity: string; name: string })[];

/** Characters of a list of texts (steps, tags) or of ingredients (quantity and name). */
export function textListLength(list: TextList | null | undefined): number {
  if (!list) return 0;
  return list.reduce(
    (sum, entry) =>
      sum + (typeof entry === "string" ? entry.length : entry.quantity.length + entry.name.length),
    0,
  );
}

export const TEXT_LIST_TOO_LONG = `at most ${ITEM_TEXT_MAX_LENGTH} characters in total`;

/** A list's entries share one budget: many short entries cannot pile up past the cap. */
export function withinTextBudget(list: TextList | null | undefined): boolean {
  return textListLength(list) <= ITEM_TEXT_MAX_LENGTH;
}
