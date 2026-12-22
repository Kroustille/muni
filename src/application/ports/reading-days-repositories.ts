import type { ReadingDay, ReadingDayWire } from "@/domain/reading-day";
import type { RemoteRowStore } from "./remote-row-store";
import type { PushTransactions } from "./push-transactions";

/** One write to a reading day (026), built by `reading-day-changes.ts`. */
export type ReadingDayChange = {
  id: string;
  /** Runs inside the transaction: synchronous. undefined = write nothing. */
  apply(stored: ReadingDay | undefined): ReadingDay | undefined;
};

/** Local (IndexedDB) reading days. Removed rows are left out unless `includeDeleted`. */
export type ReadingDayStore = {
  /** `range` bounds are both included. */
  list(
    range?: { startDate: string; endDate: string },
    options?: { includeDeleted?: boolean },
  ): Promise<ReadingDay[]>;
  listByBook(bookId: string, options?: { includeDeleted?: boolean }): Promise<ReadingDay[]>;
  /** One transaction over the rows and their outbox; notifies once, only when something changed. */
  write(changes: readonly ReadingDayChange[]): Promise<void>;
  subscribe(listener: () => void): () => void;
};

/** The local store as the sync engine needs it. */
export type ReadingDaySyncStore = ReadingDayStore &
  RemoteRowStore<ReadingDay> & {
    get(id: string): Promise<ReadingDay | undefined>;
    outbox(): Promise<string[]>;
  };

/** `started_at`: this device's first opening of 026, sent until the server has answered one. */
export type ReadingDaysPush = { days: ReadingDayWire[]; started_at?: string };
/** `started_at`: the account's first use of 026, the earliest one the server was sent (D7). */
export type ReadingDaysPushResult = { days: ReadingDayWire[]; started_at: string | null };
export type ReadingDaysPullResult = ReadingDaysPushResult & { cursor: string; hasMore: boolean };

export type ReadingDaysRemoteStore = {
  push(body: ReadingDaysPush): Promise<ReadingDaysPushResult>;
  pull(since: string | null, limit: number): Promise<ReadingDaysPullResult>;
};

/** One server transaction; `findDays` locks its rows (FOR UPDATE). */
export interface ReadingDaysServerTransaction {
  findDays(userId: string, ids: string[]): Promise<ReadingDayWire[]>;
  /** `wire.server_updated_at` is persisted. */
  upsertDay(userId: string, wire: ReadingDayWire): Promise<ReadingDayWire>;
  /** Keeps the earlier of `startedAt` and the stored start date, and returns it. */
  keepEarliestStart(userId: string, startedAt: string): Promise<string>;
  findStart(userId: string): Promise<string | null>;
}

/** Server (Postgres) side of `/api/sync/reading-days/*`; every call is scoped to `userId`. */
export interface ReadingDaysServerRepository extends PushTransactions<ReadingDaysServerTransaction> {
  pullDaysSince(userId: string, since: Date | null, limit: number): Promise<ReadingDayWire[]>;
  findStart(userId: string): Promise<string | null>;
}
