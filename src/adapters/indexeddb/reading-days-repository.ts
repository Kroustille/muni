import type {
  ReadingDayChange,
  ReadingDaySyncStore,
} from "@/application/ports/reading-days-repositories";
import type { ReadingDay } from "@/domain/reading-day";
import type { MuniDb } from "./db";
import { resolveRemoteRow } from "./remote-row";

type ReadingDayChannel = { subscribe(listener: () => void): () => void; notify(): void };

const channels = new WeakMap<MuniDb, ReadingDayChannel>();

/**
 * The listeners of the reading days of one connection. The item repository writes days too (026
 * D3), so both go through here: a page change wakes the readers of reading days.
 */
export function readingDayChannel(db: MuniDb): ReadingDayChannel {
  const existing = channels.get(db);
  if (existing !== undefined) return existing;
  const listeners = new Set<() => void>();
  const channel: ReadingDayChannel = {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    notify() {
      for (const listener of [...listeners]) listener();
    },
  };
  channels.set(db, channel);
  return channel;
}

/** The two object stores, as seen from the transaction that writes them. */
type RowsInTransaction = {
  get(id: string): Promise<ReadingDay | undefined>;
  put(row: ReadingDay): Promise<unknown>;
};
type OutboxInTransaction = { put(entry: { id: string }): Promise<unknown> };

/**
 * Applies changes inside the caller's transaction, one after the other: each sees what the
 * previous one stored. Awaits nothing but the transaction's own requests, or IndexedDB would
 * commit it halfway. Tells whether anything was written.
 */
export async function applyReadingDayChanges(
  rows: RowsInTransaction,
  outbox: OutboxInTransaction,
  changes: readonly ReadingDayChange[],
): Promise<boolean> {
  let changed = false;
  for (const change of changes) {
    const next = change.apply(await rows.get(change.id));
    if (next === undefined) continue;
    await rows.put(next);
    await outbox.put({ id: next.id });
    changed = true;
  }
  return changed;
}

/** The reading days of this device (026), with their outbox. */
export function createIndexedDbReadingDayStore(db: MuniDb): ReadingDaySyncStore {
  const channel = readingDayChannel(db);
  const visible = (rows: ReadingDay[], includeDeleted = false): ReadingDay[] =>
    includeDeleted ? rows : rows.filter((row) => row.deletedAt === null);

  return {
    get: (id) => db.get("readingDays", id),

    async list(range, options) {
      if (range === undefined) {
        return visible(await db.getAll("readingDays"), options?.includeDeleted);
      }
      // IndexedDB refuses a range that ends before it starts.
      if (range.startDate > range.endDate) return [];
      const between = IDBKeyRange.bound(range.startDate, range.endDate);
      return visible(
        await db.getAllFromIndex("readingDays", "readOn", between),
        options?.includeDeleted,
      );
    },

    async listByBook(bookId, options) {
      return visible(
        await db.getAllFromIndex("readingDays", "bookId", bookId),
        options?.includeDeleted,
      );
    },

    async write(changes) {
      if (changes.length === 0) return;
      const tx = db.transaction(["readingDays", "readingDayOutbox"], "readwrite");
      const done = tx.done;
      let changed: boolean;
      try {
        changed = await applyReadingDayChanges(
          tx.objectStore("readingDays"),
          tx.objectStore("readingDayOutbox"),
          changes,
        );
      } catch (error) {
        try {
          tx.abort(); // no change is written when one of them fails
        } catch {
          // Already aborted by the failed request.
        }
        await done.catch(() => undefined);
        throw error;
      }
      await done;
      if (changed) channel.notify();
    },

    subscribe: channel.subscribe,

    async outbox() {
      return db.getAllKeys("readingDayOutbox");
    },

    async resolveRemote(id, resolve) {
      const { written } = await resolveRemoteRow(db, "readingDays", id, resolve);
      if (written) channel.notify();
    },
  };
}
