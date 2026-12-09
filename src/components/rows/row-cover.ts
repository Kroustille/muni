import { coverPathFor } from "@/application/covers/cover-path";
import type { Item } from "@/domain/item";

/**
 * Cover or poster URL for a list row (016 US5), or null for the typographic placeholder:
 * recipes, courses, music and items without catalogue ids never make a request.
 */
export function rowCoverSrc(item: Item): string | null {
  return coverPathFor(item);
}
