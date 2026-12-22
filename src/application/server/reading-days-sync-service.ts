import type {
  ReadingDaysPullResult,
  ReadingDaysPush,
  ReadingDaysPushResult,
  ReadingDaysServerRepository,
} from "@/application/ports/reading-days-repositories";
import { parseHlc } from "@/domain/clock";
import {
  mergeReadingDay,
  readingDayId,
  readingDayWireSchema,
  type ReadingDayWire,
} from "@/domain/reading-day";
import { openPull, pullCursor, readPage } from "./pull-cursor";
import { createServerClock } from "./server-clock";
import { SyncAuthError, SyncValidationError, type RowError } from "./sync-service";
import { resolveRow, validateRows } from "./synced-rows";

/**
 * Server side of `/api/sync/reading-days/*` (026, plan § Sync). Every row is checked before
 * anything is written: one bad row rejects the batch (422) and writes nothing. Whether the book
 * exists is not checked: its row may arrive later (plan D2).
 */
export type ReadingDaysSyncService = {
  push(userId: string, body: ReadingDaysPush): Promise<ReadingDaysPushResult>;
  pull(userId: string, since: string | null, limit: number): Promise<ReadingDaysPullResult>;
};

/** Shape checks of the pushed rows (synchronous; the route runs them before the service). */
export function validatePushReadingDays(days: unknown[]): ReadingDayWire[] {
  return validateRows(days, "reading day", readingDayWireSchema);
}

const DAY_MS = 86_400_000;
/** The `integer` column's largest value. */
const MAX_PAGE = 2_147_483_647;

/** The latest day a device may record: the server's UTC date + 1 (any zone up to UTC+14). */
function latestAcceptedDay(now: Date): string {
  return new Date(now.getTime() + DAY_MS).toISOString().slice(0, 10);
}

/** A malformed stamp would fail the merge here, and the clock of every device that pulls it. */
function hasMalformedStamp(row: ReadingDayWire): boolean {
  try {
    Object.values(row.fields_updated_at).forEach(parseHlc);
    return false;
  } catch {
    return true;
  }
}

async function rowIssue(row: ReadingDayWire, latestDay: string): Promise<string | null> {
  if (row.id !== (await readingDayId(row.book_id, row.read_on))) {
    return "id does not match book and day";
  }
  if (row.read_on > latestDay) return "read_on is in the future";
  if (row.page !== null && row.page > MAX_PAGE) return "page is out of range";
  if (hasMalformedStamp(row)) return "malformed field stamp";
  return null;
}

function rejectRows(rows: readonly ReadingDayWire[], issues: readonly (string | null)[]): void {
  const errors: RowError[] = rows.flatMap((row, index) => {
    const message = issues[index];
    return message ? [{ index, id: row.id, message }] : [];
  });
  if (errors.length > 0) throw new SyncValidationError(errors);
}

/** The device's first use, never after the server's time. */
function cappedStart(startedAt: string, now: Date): string {
  return new Date(Math.min(Date.parse(startedAt), now.getTime())).toISOString();
}

export function createReadingDaysSyncService(deps: {
  repository: ReadingDaysServerRepository;
  now?: () => Date;
}): ReadingDaysSyncService {
  const now = deps.now ?? (() => new Date());
  const clock = createServerClock(now);

  return {
    async push(userId, body) {
      if (!userId) throw new SyncAuthError();
      const days = validatePushReadingDays(body.days);
      const latestDay = latestAcceptedDay(now());
      rejectRows(days, await Promise.all(days.map((row) => rowIssue(row, latestDay))));

      const saved = await deps.repository.transaction(userId, async (tx) => {
        const ids = [...new Set(days.map((row) => row.id))];
        const stored = new Map((await tx.findDays(userId, ids)).map((row) => [row.id, row]));
        rejectRows(
          days,
          days.map((row) => {
            const existing = stored.get(row.id);
            if (existing === undefined) return null;
            return existing.book_id === row.book_id && existing.read_on === row.read_on
              ? null
              : "reading day identity is immutable";
          }),
        );

        for (const row of days) {
          const existing = stored.get(row.id);
          // Merged first: a row that adds nothing (older evidence of the day) then equals the
          // stored one, which keeps its stamp and is not pulled again by every device.
          const merged = existing === undefined ? row : mergeReadingDay(existing, row);
          const resolved = resolveRow(merged, existing, mergeReadingDay, clock.nextStamp);
          stored.set(
            row.id,
            resolved === existing ? existing : await tx.upsertDay(userId, resolved),
          );
        }

        const started_at =
          body.started_at === undefined
            ? await tx.findStart(userId)
            : await tx.keepEarliestStart(userId, cappedStart(body.started_at, now()));
        return { days: ids.flatMap((id) => stored.get(id) ?? []), started_at };
      });
      await clock.catchUp();
      return saved;
    },

    async pull(userId, since, limit) {
      if (!userId) throw new SyncAuthError();
      const sinceDate = since === null ? null : new Date(since);
      const horizon = await openPull(deps.repository, userId, clock);
      const [days, started_at] = await Promise.all([
        readPage(limit, (size) => deps.repository.pullDaysSince(userId, sinceDate, size)),
        deps.repository.findStart(userId),
      ]);
      return { days: days.rows, ...pullCursor([days], since, horizon), started_at };
    },
  };
}
