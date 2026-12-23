import type { ItemType } from "@/domain/item";

/**
 * The types whose page is edited where it is read (028), swapped one stage at a time. The others
 * keep « Modifier » and their form until stage 3.
 */
const DIRECT_ITEM_TYPES: ReadonlySet<ItemType> = new Set([
  "book",
  "movie",
  "recipe",
  "music_artist",
  "music_track",
  "shopping",
  "idea",
]);

export function isDirectItemType(type: ItemType): boolean {
  return DIRECT_ITEM_TYPES.has(type);
}
