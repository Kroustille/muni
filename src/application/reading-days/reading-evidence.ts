import type { Item } from "@/domain/item";
import { formatHlc, parseHlc } from "@/domain/clock";
import { recordedFinishDate } from "@/domain/item-finish";
import {
  DEFAULT_ACTIVITY_TIMEZONE,
  fieldStampToEpochMs,
  fieldStampToLocalDateKey,
} from "@/application/shared/activity-days";
import { datedFinishDay } from "@/application/shared/finish-day";

/**
 * What a book's own stamps still tell about past reading (026, FR-020 to FR-022). Together with
 * the finish days, the evidence gives exactly the days the pre-026 rule derived. It holds for
 * deleted books too, whose days come back with them. Evidence dated after today is the writer's to
 * leave for later: nothing here knows the time.
 */
export type ReadingEvidence = {
  bookId: string;
  /** Europe/Paris day of the gesture. */
  readOn: string;
  /** HLC stamp of the gesture itself, never a new one (plan D5). */
  stamp: string;
  page: number | null;
  insightsOnly: boolean;
};

/**
 * Device part of an HLC made from an ISO or date-only stamp: the same on every device, so they all
 * keep the same row.
 */
const CONVERTED_STAMP_DEVICE = "0";

/** ISO instants and dates also read as (absurd) HLCs, « 2026-03-15 » being wall time 2026. */
const ISO_LIKE = /^\d{4}-\d{2}-\d{2}(?:$|[T ])/;

function toHlc(stamp: string): string | null {
  if (!ISO_LIKE.test(stamp)) {
    try {
      parseHlc(stamp);
      return stamp;
    } catch {
      // Another date format: converted below, as the old rule read it.
    }
  }
  const ms = fieldStampToEpochMs(stamp);
  if (ms === null) return null;
  return formatHlc({ wallMs: Math.max(0, ms), counter: 0, deviceId: CONVERTED_STAMP_DEVICE });
}

/** The calendar day a stamp falls on, or null when it is malformed. */
export function stampDay(
  stamp: string,
  timeZone: string = DEFAULT_ACTIVITY_TIMEZONE,
): string | null {
  return fieldStampToLocalDateKey(stamp, timeZone);
}

function evidenceFrom(
  book: Item,
  stamp: string | undefined,
  timeZone: string,
  told: Pick<ReadingEvidence, "page" | "insightsOnly">,
): ReadingEvidence | null {
  if (!stamp) return null;
  const readOn = stampDay(stamp, timeZone);
  const hlc = toHlc(stamp);
  if (readOn === null || hlc === null) return null;
  return { bookId: book.id, readOn, stamp: hlc, ...told };
}

/** The last page change of a book that has a page: a day read, whenever it was. */
export function pageEvidence(
  book: Item,
  timeZone: string = DEFAULT_ACTIVITY_TIMEZONE,
): ReadingEvidence | null {
  if (book.type !== "book" || !book.pagesRead) return null;
  return evidenceFrom(book, book.fieldsUpdatedAt.pagesRead, timeZone, {
    page: book.pagesRead,
    insightsOnly: false,
  });
}

/**
 * Everything else the pre-026 rule counted. Only « En cours » is reading; the rest is kept for
 * `/books/insights` alone. The finish day is left out: it is derived, never recorded (FR-012).
 */
export function statusEvidence(
  book: Item,
  timeZone: string = DEFAULT_ACTIVITY_TIMEZONE,
): ReadingEvidence[] {
  if (book.type !== "book") return [];
  const stamps = book.fieldsUpdatedAt;
  const found: (ReadingEvidence | null)[] = [];
  const insights = (stamp: string | undefined) =>
    evidenceFrom(book, stamp, timeZone, { page: null, insightsOnly: true });

  // « Terminé quand ? » answered: that day alone dates the book, not the day it was marked.
  const recorded = recordedFinishDate(book);
  const answered = recorded !== null && recorded.kind !== "unrecorded";

  if (book.status === "reading") {
    found.push(evidenceFrom(book, stamps.status, timeZone, { page: null, insightsOnly: false }));
  } else if (book.status && !answered) {
    found.push(insights(stamps.status));
  }
  if (!book.pagesRead) found.push(insights(stamps.pagesRead));
  if (!answered) found.push(insights(stamps.read));

  const finishDay = datedFinishDay(book, timeZone);
  // One gesture often stamps several fields (« En cours » and the page it clears): told once, and
  // « En cours », looked at first, wins.
  const byStamp = new Map<string, ReadingEvidence>();
  for (const evidence of found) {
    if (evidence === null || evidence.readOn === finishDay || byStamp.has(evidence.stamp)) continue;
    byStamp.set(evidence.stamp, evidence);
  }
  return [...byStamp.values()];
}

/**
 * The evidence that counts given the account's first use of 026 (ISO time): a status change made
 * after it is no reading (FR-021, D7), while a page change always is (FR-022).
 */
export function evidenceUpTo(
  evidence: readonly ReadingEvidence[],
  startedAt: string,
): ReadingEvidence[] {
  const startMs = Date.parse(startedAt);
  return evidence.filter(({ page, stamp }) => page !== null || parseHlc(stamp).wallMs <= startMs);
}
