import { ITEM_TYPES, type Item, type ItemType } from "@/domain/item";

/**
 * One list of the Bibliothèque: its size and the one count its status line names
 * (016 ui-routes): books in progress, series in progress, tracks still to listen to,
 * shopping still to buy. Lists without such a count keep `highlight` at 0.
 */
export type LibraryListOverview = { total: number; highlight: number };

export type LibraryOverview = Record<ItemType, LibraryListOverview>;

export function emptyLibraryOverview(): LibraryOverview {
  return Object.fromEntries(
    ITEM_TYPES.map((type) => [type, { total: 0, highlight: 0 }]),
  ) as LibraryOverview;
}

/** Whether an item counts in its list's status line. Films never are « en cours » (003). */
function isHighlighted(item: Item): boolean {
  switch (item.type) {
    case "book":
      return item.status === "reading";
    case "movie":
      return item.status === "in_progress";
    case "music_track":
      return item.status === "to_listen";
    case "shopping":
      return !item.checked;
    default:
      return false;
  }
}

/** Per-list counts for the Bibliothèque, from the live (not deleted) items on the device. */
export function libraryOverview(items: readonly Item[]): LibraryOverview {
  const overview = emptyLibraryOverview();
  for (const item of items) {
    if (item.deletedAt !== null) continue;
    const list = overview[item.type];
    list.total += 1;
    if (isHighlighted(item)) list.highlight += 1;
  }
  return overview;
}
