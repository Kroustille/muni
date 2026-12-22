import type { ReadingDayChange } from "@/application/ports/reading-days-repositories";
import { parseHlc } from "@/domain/clock";
import {
  mergeReadingDay,
  readingDayId,
  readingDayToWire,
  wireToReadingDay,
  type ReadingDay,
} from "@/domain/reading-day";
import type { ReadingEvidence } from "./reading-evidence";

/**
 * Every write to a reading day (026, plan D4): a small row holding only what the gesture says,
 * merged into the stored one inside the transaction. « The later gesture wins » therefore holds
 * the same way locally, on the server and between devices.
 */

type DayKey = { bookId: string; readOn: string; stamp: string };

const stampTime = (stamp: string): string => new Date(parseHlc(stamp).wallMs).toISOString();

/** What a gesture says of the day; `page` is left out when it says nothing of the page. */
type Said = { deleted: boolean; page?: number | null; insightsOnly: boolean };

async function gestureRow({ bookId, readOn, stamp }: DayKey, said: Said): Promise<ReadingDay> {
  const at = stampTime(stamp);
  return {
    id: await readingDayId(bookId, readOn),
    bookId,
    readOn,
    page: said.page ?? null,
    insightsOnly: said.insightsOnly,
    createdAt: at,
    deletedAt: said.deleted ? at : null,
    fieldsUpdatedAt: { ...(said.page === undefined ? {} : { page: stamp }), deletedAt: stamp },
  };
}

function sameRow(a: ReadingDay, b: ReadingDay): boolean {
  return (
    a.page === b.page &&
    a.insightsOnly === b.insightsOnly &&
    a.createdAt === b.createdAt &&
    a.deletedAt === b.deletedAt &&
    a.fieldsUpdatedAt.page === b.fieldsUpdatedAt.page &&
    a.fieldsUpdatedAt.deletedAt === b.fieldsUpdatedAt.deletedAt
  );
}

function mergeInto(stored: ReadingDay | undefined, row: ReadingDay): ReadingDay | undefined {
  if (stored === undefined) return row;
  const merged = wireToReadingDay(mergeReadingDay(readingDayToWire(stored), readingDayToWire(row)));
  return sameRow(stored, merged) ? undefined : merged;
}

async function mergeChange(key: DayKey, said: Said): Promise<ReadingDayChange> {
  const row = await gestureRow(key, said);
  return { id: row.id, apply: (stored) => mergeInto(stored, row) };
}

/** The book was read that day. Without `page`, the page the day already has stays. */
export function recordDay(input: DayKey & { page?: number | null }): Promise<ReadingDayChange> {
  return mergeChange(input, { deleted: false, page: input.page, insightsOnly: false });
}

/**
 * A removal says nothing of what kind of day it was: `insightsOnly: true` leaves the merged value
 * to the other side.
 */
const REMOVED: Said = { deleted: true, insightsOnly: true };

/** Removes the day; written even when no row exists, so older evidence cannot bring it back. */
export function removeDay(input: DayKey): Promise<ReadingDayChange> {
  return mergeChange(input, REMOVED);
}

/** « Où en es-tu ? »: the day's page, null clearing it. */
export function setDayPage(input: DayKey & { page: number | null }): Promise<ReadingDayChange> {
  return mergeChange(input, { deleted: false, page: input.page, insightsOnly: false });
}

/**
 * The page change stamped just before `stamp` was not reading (the « Annuler » of a status change,
 * D6): leaves a removed row, so that evidence cannot record the day. A day already live stays.
 */
export async function declineDay(input: DayKey): Promise<ReadingDayChange> {
  const removal = await removeDay(input);
  return {
    id: removal.id,
    apply: (stored) => (stored?.deletedAt === null ? undefined : removal.apply(stored)),
  };
}

/**
 * Keeps a day a book's stamps still tell, under the stamp of the gesture itself (D5): the same row
 * on every device, and never one that beats a later removal.
 */
export function keepDay(evidence: ReadingEvidence): Promise<ReadingDayChange> {
  return mergeChange(evidence, {
    deleted: false,
    page: evidence.page ?? undefined,
    insightsOnly: evidence.insightsOnly,
  });
}
