import type { Item } from "@/domain/item";

/**
 * Cover or poster URL for a list row, or null for the typographic placeholder. The only place
 * rows read a cover from: wiring 016 US5 covers is a one-line change here
 * (e.g. `return coverPathFor(item);` from `@/application/covers/cover-path`).
 */
export function rowCoverSrc(item: Item): string | null {
  void item;
  return null;
}
