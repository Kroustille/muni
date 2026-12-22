import type { PushTransactions, ServerStamped } from "@/application/ports/push-transactions";
import type { ServerClock } from "./server-clock";

/**
 * Opens a pull: waits for the pushes of this account already under way, and returns its horizon.
 * Every row stamped up to the horizon is visible to a read started after this resolves.
 *
 * Why: a push takes its account's lock before it stamps its rows (`PushTransactions`). A row
 * stamped at or before the horizon was stamped before this call, so its push is one `settled`
 * waits for. Pushes that start later stamp later than the horizon.
 */
export async function openPull(
  pushes: Pick<PushTransactions<unknown>, "settled">,
  userId: string,
  clock: ServerClock,
): Promise<string> {
  // Read before waiting: a push may start as soon as the wait ends.
  const horizon = clock.horizon();
  await pushes.settled(userId);
  return horizon;
}

type StampedRow = { server_updated_at?: string | null };

/** What one pull sends from one table. */
export type TablePage<W> = {
  rows: W[];
  /** The table has more: the server time to ask again from. Null once everything was read. */
  resumeAt: string | null;
};

/**
 * Reads one page of a table, oldest first. The next one starts strictly after `resumeAt`, so a
 * page never ends between two rows of the same server time: `resumeAt` stays before both, and the
 * first is sent again. Rows written before each took its own time share one, as do rows written
 * by two processes at once.
 */
export async function readPage<W extends StampedRow>(
  limit: number,
  read: (limit: number) => Promise<W[]>,
): Promise<TablePage<W>> {
  for (let size = limit; ; size *= 2) {
    const rows = await read(size + 1);
    const next = rows[size];
    if (next === undefined) return { rows, resumeAt: null };
    const page = rows.slice(0, size);
    const before = page.findLast((row) => row.server_updated_at !== next.server_updated_at);
    if (before !== undefined) return { rows: page, resumeAt: before.server_updated_at ?? null };
    // The whole page shares one server time: only a longer one can go past it.
  }
}

/** `readPage` for a repository that answers domain rows with their server time beside them. */
export function readStampedPage<T, W extends StampedRow>(
  repo: {
    pullSince(userId: string, since: Date | null, limit: number): Promise<ServerStamped<T>[]>;
  },
  toWire: (row: T, serverUpdatedAt: string | null) => W,
  query: { userId: string; since: Date | null; limit: number },
): Promise<TablePage<W>> {
  return readPage(query.limit, async (size) => {
    const rows = await repo.pullSince(query.userId, query.since, size);
    return rows.map(({ serverUpdatedAt, ...row }) => toWire(row as unknown as T, serverUpdatedAt));
  });
}

/**
 * Where the device's cursor goes after one pull, shared by every sync group.
 *
 * Each table is paged independently. If any table has more, the cursor must not pass where that
 * table resumes, or its remaining rows would be skipped; rows already sent from other tables are
 * simply re-sent (idempotent).
 *
 * Nor does it pass `horizon` (see `openPull`): beyond it, a row may exist that this pull could not
 * see. The few rows read beyond it, pushed while the pull was running, are sent once more.
 */
export function pullCursor(
  pages: readonly TablePage<StampedRow>[],
  since: string | null,
  horizon: string,
): { cursor: string; hasMore: boolean } {
  const resumes = pages.map((page) => page.resumeAt).filter((stamp) => stamp !== null);
  const hasMore = resumes.length > 0;
  const stamps = pages
    .flatMap((page) => page.rows)
    .map((row) => row.server_updated_at ?? null)
    .filter((stamp) => stamp !== null);
  const end = hasMore ? resumes.toSorted()[0] : stamps.toSorted().at(-1);
  if (end === undefined) return { cursor: since ?? "", hasMore: false };
  if (Date.parse(end) <= Date.parse(horizon)) return { cursor: end, hasMore };
  if (since === null || Date.parse(horizon) >= Date.parse(since)) {
    return { cursor: horizon, hasMore };
  }
  // The device is already past the horizon: the server's clock went back. A table with more still
  // moves on, or a device pulling until the last page would ask for this one for ever.
  return { cursor: hasMore ? end : since, hasMore };
}
