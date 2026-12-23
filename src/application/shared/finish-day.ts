import type { Item, ItemPatch, ItemStatus } from "@/domain/item";
import {
  finishDateField,
  finishDatePatch,
  recordedFinishDate,
  type FinishableType,
} from "@/domain/item-finish";
import {
  DEFAULT_ACTIVITY_TIMEZONE,
  fieldStampToLocalDateKey,
  fieldStampToSortInstant,
} from "./activity-days";

export type FinishDay =
  | { kind: "dated"; day: string; sortInstant: string }
  /** Finished on a day the user no longer knows: counts as read, never as an event. */
  | { kind: "undated" };

/** Stamp of the status change, for finishes saved before « Terminé quand ? » existed. */
function legacyStamp(item: Item): string | undefined {
  const stamps = item.fieldsUpdatedAt;
  return item.type === "book" ? (stamps.read ?? stamps.status) : (stamps.watched ?? stamps.status);
}

/** The write time when it falls on the finish day (orders same-day finishes), else the day. */
function sortInstantFor(item: Item, day: string, timeZone: string): string {
  const stamp = item.fieldsUpdatedAt[finishDateField(item.type as "book" | "movie")];
  if (stamp !== undefined && fieldStampToLocalDateKey(stamp, timeZone) === day) {
    return fieldStampToSortInstant(stamp);
  }
  return fieldStampToSortInstant(day);
}

/**
 * The calendar day a book was read or a film / series watched, for everything that dates it:
 * récap and « Ta semaine », Fil de vie, goals, réalisations, stats, heatmaps, celebrations.
 *
 * - an explicit day (`finishedOn`, `watchedAt`) → that day;
 * - « Je ne sais plus » → undated: still read in the library, never a dated event;
 * - neither (saved before the choice existed) → the day its status was set, so existing data
 *   does not move.
 *
 * Null when the item is not finished (deleted items are the caller's business).
 */
export function finishDayOf(item: Item, timeZone: string): FinishDay | null {
  const recorded = recordedFinishDate(item);
  if (recorded === null) return null;
  if (recorded.kind === "unknown") return { kind: "undated" };
  if (recorded.kind === "date") {
    return {
      kind: "dated",
      day: recorded.date,
      sortInstant: sortInstantFor(item, recorded.date, timeZone),
    };
  }
  const stamp = legacyStamp(item);
  const day = stamp === undefined ? null : fieldStampToLocalDateKey(stamp, timeZone);
  if (stamp === undefined || day === null) return { kind: "undated" };
  return { kind: "dated", day, sortInstant: fieldStampToSortInstant(stamp) };
}

/** The finish day, or null when the item is not finished or was finished on an unknown day. */
export function datedFinishDay(item: Item, timeZone: string): string | null {
  const finish = finishDayOf(item, timeZone);
  return finish?.kind === "dated" ? finish.day : null;
}

/** The item was finished on `dayKey` (celebrations only fire for a finish dated today). */
export function finishedOnDay(item: Item, dayKey: string, timeZone: string): boolean {
  return datedFinishDay(item, timeZone) === dayKey;
}

/**
 * What « Annuler » of a status change writes besides the values it replaced (028). A finish from
 * before « Terminé quand ? » has its day in its stamps only, and « Annuler » stamps the status
 * again: that day is written down as the answer, or the item would be finished today. Nothing for
 * a day already answered, an item not finished, or a status left as it was.
 */
export function derivedFinishDayPatch(
  before: Item,
  newStatus: ItemStatus | null,
  timeZone: string = DEFAULT_ACTIVITY_TIMEZONE,
): ItemPatch {
  if (newStatus === before.status) return {};
  if (recordedFinishDate(before)?.kind !== "unrecorded") return {};
  const day = datedFinishDay(before, timeZone);
  return day === null
    ? finishDatePatch(before.type as FinishableType, { kind: "unknown" }, "")
    : finishDatePatch(before.type as FinishableType, { kind: "date", date: day }, day);
}
