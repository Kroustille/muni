import type { ReadingDayChange } from "@/application/ports/reading-days-repositories";
import type { Item } from "@/domain/item";
import { declineDay, keepDay, recordDay, removeDay } from "./reading-day-changes";
import { pageEvidence, stampDay } from "./reading-evidence";

/** What the gesture behind an item write says of the book's reading days (026). */
export type ReadingWrite =
  /** « Annuler » of a status change: the page it puts back is not reading (D6). */
  | { kind: "undo" }
  /** « J'ai lu aujourd'hui », with the status it changes. */
  | { kind: "mark"; day: string }
  /** « Annuler » of a mark, with the status it puts back. */
  | { kind: "unmark"; day: string };

/** `mark` and `unmark` write their day even when the item itself does not change. */
export function markChange(
  bookId: string,
  reading: ReadingWrite | undefined,
  stamp: string,
): Promise<ReadingDayChange>[] {
  if (reading === undefined || reading.kind === "undo") return [];
  const day = { bookId, readOn: reading.day, stamp };
  return [reading.kind === "mark" ? recordDay(day) : removeDay(day)];
}

/**
 * The reading days a write from `before` to `after` changes, to store in the item's transaction
 * (plan § Item writes). `stamp` is the write's own; `nextStamp` ticks the clock once more, only for
 * a page put back by « Annuler ».
 */
export async function readingDaysOfWrite(input: {
  before: Item;
  after: Item;
  stamp: string;
  reading: ReadingWrite | undefined;
  nextStamp: () => Promise<string>;
}): Promise<ReadingDayChange[]> {
  const { before, after, stamp, reading, nextStamp } = input;
  if (after.type !== "book") return [];
  const changes: Promise<ReadingDayChange>[] = [];

  if (after.fieldsUpdatedAt.pagesRead === stamp) {
    // The stamp this write replaces may tell a day no row holds yet.
    const replaced = pageEvidence(before);
    if (replaced !== null) changes.push(keepDay(replaced));

    // The day of the stamp, not of the clock: evidence of this page must name the same row.
    const readOn = stampDay(stamp);
    // `0` over nothing is an empty field left, not a page.
    const isNew = after.pagesRead !== null && after.pagesRead !== (before.pagesRead ?? 0);
    if (readOn !== null && isNew && reading?.kind !== "undo") {
      changes.push(recordDay({ bookId: after.id, readOn, stamp, page: after.pagesRead }));
    } else if (readOn !== null && pageEvidence(after) !== null) {
      // A page stamped without being read: a later removal keeps its stamp from telling a day.
      changes.push(declineDay({ bookId: after.id, readOn, stamp: await nextStamp() }));
    }
  }
  return Promise.all([...changes, ...markChange(after.id, reading, stamp)]);
}

/** The day of a book created with a page above 0. */
export async function readingDaysOfCreate(book: Item): Promise<ReadingDayChange[]> {
  const evidence = pageEvidence(book);
  return evidence === null ? [] : [await keepDay(evidence)];
}
