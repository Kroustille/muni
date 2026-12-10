import type { Item, ItemPatch, ItemStatus, ItemType } from "./item";

/**
 * When a book was read or a film / series watched (002 / 003, « Terminé quand ? »).
 *
 * Two stored fields carry it, synced field by field like every item field:
 * - the calendar day: `finishedOn` on books, the existing `watchedAt` on films and series;
 * - `finishDateUnknown`, shared by both: « Je ne sais plus », a finish with no day at all.
 *
 * A finished item with neither was saved before this choice existed (or by an older client):
 * readers fall back to the moment its status was set, so existing data does not move.
 */

/** Earliest finish day accepted: before that is a typing slip, not a reading. */
export const FINISH_DATE_MIN = "1900-01-01";

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A real `YYYY-MM-DD` calendar day, not before 1900. */
export function isValidFinishDate(value: string): boolean {
  if (!CALENDAR_DATE.test(value) || value < FINISH_DATE_MIN) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/** Calendar days are ISO `YYYY-MM-DD`, so string order is chronological. */
export function finishDateIsAfter(date: string, today: string): boolean {
  return date > today;
}

/**
 * Latest finish day the server accepts: tomorrow in UTC, since a phone east of UTC (up to
 * UTC+14) is already on the next calendar day.
 */
export function latestServerFinishDate(now: Date): string {
  const tomorrow = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1),
  );
  return tomorrow.toISOString().slice(0, 10);
}

export type FinishableType = Extract<ItemType, "book" | "movie">;

/** The status that means « finished » for a type: Lu, Vu. */
export function finishedStatusFor(type: ItemType): "read" | "watched" | null {
  if (type === "book") return "read";
  if (type === "movie") return "watched";
  return null;
}

/** Field holding the finish day: `finishedOn` (books) or `watchedAt` (films, series). */
export function finishDateField(type: FinishableType): "finishedOn" | "watchedAt" {
  return type === "book" ? "finishedOn" : "watchedAt";
}

/** The book is read, or the film / series watched (deleted or not). */
export function isFinished(item: Pick<Item, "type" | "status">): boolean {
  const status = finishedStatusFor(item.type);
  return status !== null && item.status === status;
}

export type RecordedFinishDate =
  | { kind: "date"; date: string }
  | { kind: "unknown" }
  /** Finished before « Terminé quand ? » existed: readers use the status stamp. */
  | { kind: "unrecorded" };

/**
 * What the user said about the finish day; null when the item is not finished. An explicit day
 * wins over the unknown flag (a client that does not know the flag can still write a day).
 */
export function recordedFinishDate(item: Item): RecordedFinishDate | null {
  if (!isFinished(item)) return null;
  // Loose checks: items stored on a device before these fields existed lack the keys.
  const date = item.type === "book" ? item.finishedOn : item.watchedAt;
  if (date != null) return { kind: "date", date };
  if (item.finishDateUnknown === true) return { kind: "unknown" };
  return { kind: "unrecorded" };
}

/** The three answers to « Terminé quand ? » / « Vu quand ? ». */
export type FinishDateChoice =
  | { kind: "today" }
  | { kind: "date"; date: string }
  | { kind: "unknown" };

/** Patch storing one answer; `todayKey` is the user's calendar day. */
export function finishDatePatch(
  type: FinishableType,
  choice: FinishDateChoice,
  todayKey: string,
): ItemPatch {
  const field = finishDateField(type);
  switch (choice.kind) {
    case "today":
      return { [field]: todayKey, finishDateUnknown: false };
    case "date":
      return { [field]: choice.date, finishDateUnknown: false };
    case "unknown":
      return { [field]: null, finishDateUnknown: true };
  }
}

/** Patch for an item leaving Lu / Vu: the finish day goes with it. */
export function clearedFinishDatePatch(type: FinishableType): ItemPatch {
  return { [finishDateField(type)]: null, finishDateUnknown: false };
}

/**
 * Finish-date side of a status change: entering Lu / Vu dates it today (the one-tap default of
 * « Terminé quand ? »), any other status clears it. Empty for types without a finish.
 */
export function finishDateForStatus(
  type: ItemType,
  status: ItemStatus | null,
  todayKey: string,
): ItemPatch {
  if (type !== "book" && type !== "movie") return {};
  return status === finishedStatusFor(type)
    ? finishDatePatch(type, { kind: "today" }, todayKey)
    : clearedFinishDatePatch(type);
}

/** The answer matching what is stored, to show it selected; null when nothing was answered. */
export function finishDateChoiceOf(item: Item, todayKey: string): FinishDateChoice | null {
  const recorded = recordedFinishDate(item);
  if (recorded === null || recorded.kind === "unrecorded") return null;
  if (recorded.kind === "unknown") return { kind: "unknown" };
  return recorded.date === todayKey ? { kind: "today" } : { kind: "date", date: recorded.date };
}
