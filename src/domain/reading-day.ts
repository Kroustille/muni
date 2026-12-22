import { z } from "zod";

import { compareHlc } from "@/domain/clock";
import { deterministicUuid } from "@/domain/deterministic-uuid";
import { hasFieldsNewerThan, mergeLwwWire } from "@/domain/fitness/merge-lww";
import {
  calendarDateSchema,
  createSnakeCodec,
  timestampSchema,
} from "@/domain/memories-growth-shared";

/**
 * « J'ai lu aujourd'hui » (026): one row per book and Europe/Paris day, with the page reached when
 * it is known. The id is derived from the book and the day, so two devices recording the same day
 * offline write the same row (plan D1). Both are the row's identity and never change. Removing is
 * a soft delete, and recording the day again restores the row.
 */

/** Fixed namespace for 026 ids. Never change it: devices derive the same ids from it. */
export const READING_DAYS_NAMESPACE = "2f9c7d14-6b3e-4a85-8d21-026026026026";

export function readingDayId(bookId: string, readOn: string): Promise<string> {
  return deterministicUuid(READING_DAYS_NAMESPACE, `reading_day:${bookId}:${readOn}`);
}

export type ReadingDay = {
  id: string;
  bookId: string;
  /** Europe/Paris calendar day `YYYY-MM-DD`. */
  readOn: string;
  /** The last page known on that day; null when the day was only marked as read. */
  page: number | null;
  /** A day the pre-026 rule told that is not reading: shown on `/books/insights` alone (D8). */
  insightsOnly: boolean;
  createdAt: string;
  deletedAt: string | null;
  /** HLC stamps of `page` and `deletedAt`, the only fields that change. */
  fieldsUpdatedAt: Record<string, string>;
};

/** "invalid_day" for anything but a real `YYYY-MM-DD`, "future_day" after `today`, else null. */
export function validateReadingDay(
  day: string,
  today: string,
): "invalid_day" | "future_day" | null {
  if (!calendarDateSchema.safeParse(day).success) return "invalid_day";
  return day > today ? "future_day" : null;
}

/** Same rule as a book's `pages_read`. */
const pageSchema = z.number().int().min(0).nullable();

export const readingDaySchema = z.strictObject({
  id: z.uuid(),
  bookId: z.uuid(),
  readOn: calendarDateSchema,
  page: pageSchema,
  insightsOnly: z.boolean(),
  createdAt: timestampSchema,
  deletedAt: timestampSchema.nullable(),
  fieldsUpdatedAt: z.record(z.string(), z.string()),
});

/** Wire (and Postgres column) shape; strict, so a `user_id` key is refused. */
export const readingDayWireSchema = z.strictObject({
  id: z.uuid(),
  book_id: z.uuid(),
  read_on: calendarDateSchema,
  page: pageSchema,
  insights_only: z.boolean(),
  created_at: timestampSchema,
  deleted_at: timestampSchema.nullable(),
  fields_updated_at: z.record(z.string(), z.string()),
  server_updated_at: timestampSchema.nullable().optional(),
});
export type ReadingDayWire = z.infer<typeof readingDayWireSchema>;

const codec = createSnakeCodec({
  bookId: "book_id",
  readOn: "read_on",
  insightsOnly: "insights_only",
  createdAt: "created_at",
  deletedAt: "deleted_at",
});

export function readingDayToWire(
  row: ReadingDay,
  serverUpdatedAt: string | null = null,
): ReadingDayWire {
  return codec.toWire(row, serverUpdatedAt) as ReadingDayWire;
}

export function wireToReadingDay(wire: ReadingDayWire): ReadingDay {
  return readingDaySchema.parse(codec.fromWire(wire));
}

const MERGED_FIELDS = ["page", "deleted_at"] as const satisfies readonly (keyof ReadingDayWire)[];

function earliest(a: string, b: string): string {
  const order = Date.parse(a) - Date.parse(b);
  if (order !== 0) return order < 0 ? a : b;
  return a <= b ? a : b;
}

/** Both sides changed `deleted_at` at the very same stamp, and only one of them removed the day. */
function removalTie(a: ReadingDayWire, b: ReadingDayWire): boolean {
  if ((a.deleted_at === null) === (b.deleted_at === null)) return false;
  const x = a.fields_updated_at.deleted_at;
  const y = b.fields_updated_at.deleted_at;
  if (x === undefined || y === undefined) return x === y;
  return compareHlc(x, y) === 0;
}

/**
 * Merges two copies of a day: the page and the removal by their stamp, `insights_only` true only
 * when both sides say so, the earliest creation. Commutative, associative and idempotent.
 *
 * On equal stamps the removal wins. The generic merge would keep `null`, so evidence carrying the
 * stamp of the change a removal came with would bring the day back.
 */
export function mergeReadingDay(local: ReadingDayWire, remote: ReadingDayWire): ReadingDayWire {
  const merged = mergeLwwWire(local, remote, MERGED_FIELDS);
  return {
    ...merged,
    deleted_at: removalTie(local, remote)
      ? (local.deleted_at ?? remote.deleted_at)
      : merged.deleted_at,
    insights_only: local.insights_only && remote.insights_only,
    created_at: earliest(local.created_at, remote.created_at),
  };
}

/**
 * Whether `local` holds something the server row lacks, so it must stay queued: a later stamp, or
 * what the merge keeps without one (a day that is reading, a removal at the same stamp).
 */
export function holdsUnsyncedReadingDay(local: ReadingDayWire, remote: ReadingDayWire): boolean {
  return (
    hasFieldsNewerThan(local, remote) ||
    (!local.insights_only && remote.insights_only) ||
    (local.deleted_at !== null && removalTie(local, remote))
  );
}
