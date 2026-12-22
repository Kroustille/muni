import type { Item, ItemPatch } from "@/domain/item";
import {
  activityStatusTransitionStamp,
  DEFAULT_ACTIVITY_TIMEZONE,
} from "@/application/shared/activity-days";

export const DEFAULT_READING_TIMEZONE = DEFAULT_ACTIVITY_TIMEZONE;

/**
 * Extra `fieldsUpdatedAt` keys for book patches: `read` keeps when the book was last marked « Lu »,
 * which dates finishes saved before « Terminé quand ? » (`datedFinishDay`).
 */
export function readingActivityFieldStamps(
  item: Item,
  patch: ItemPatch,
  stamp: string,
): Record<string, string> {
  return activityStatusTransitionStamp(item, "book", patch, stamp, "read", "read");
}
