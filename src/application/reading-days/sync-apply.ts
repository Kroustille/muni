import type { IdGenerator } from "@/application/ports/id-generator";
import type { MetaStore } from "@/application/ports/item-repository";
import type { ReadingDaySyncStore } from "@/application/ports/reading-days-repositories";
import {
  applyPushedRows,
  applyRemoteRows,
  collectQueuedRows,
  type SyncedTable,
} from "@/application/sync/remote-rows";
import { compareHlc, formatHlc, parseHlc, receiveHlc } from "@/domain/clock";
import {
  holdsUnsyncedReadingDay,
  mergeReadingDay,
  readingDayToWire,
  wireToReadingDay,
  type ReadingDay,
  type ReadingDayWire,
} from "@/domain/reading-day";

export type ReadingDaysSyncApply = {
  /** The wire form of the queued rows `ids`, as they are now. */
  collect(ids: string[]): Promise<ReadingDayWire[]>;
  /**
   * Writes server rows locally. A day edited here since it was last pushed keeps those edits:
   * merged field by field and still queued (`resolveRemoteRow`).
   */
  applyRemote(days: ReadingDayWire[]): Promise<void>;
  /** Writes a push answer and dequeues the rows the server now holds in full. */
  applyPushed(sent: ReadingDayWire[], answer: ReadingDayWire[]): Promise<void>;
};

export type ReadingDaysSyncApplyDeps = {
  meta: MetaStore;
  days: ReadingDaySyncStore;
  idGenerator: IdGenerator;
  now: () => number;
};

function latestStamp(rows: readonly ReadingDayWire[]): string | undefined {
  return rows
    .flatMap((row) => Object.values(row.fields_updated_at))
    .reduce<string | undefined>(
      (latest, stamp) => (latest === undefined || compareHlc(stamp, latest) > 0 ? stamp : latest),
      undefined,
    );
}

export function createReadingDaysSyncApply(deps: ReadingDaysSyncApplyDeps): ReadingDaysSyncApply {
  const { meta, days, idGenerator, now } = deps;
  const table: SyncedTable<ReadingDay, ReadingDayWire> = {
    get: (id) => days.get(id),
    resolveRemote: (id, resolve) => days.resolveRemote(id, resolve),
    toWire: (row) => readingDayToWire(row),
    fromWire: wireToReadingDay,
    merge: mergeReadingDay,
    holdsUnsynced: holdsUnsyncedReadingDay,
  };

  async function deviceId(): Promise<string> {
    const existing = await meta.get("deviceId");
    if (existing !== undefined) return existing;
    const created = idGenerator.newId();
    await meta.set("deviceId", created);
    // Written once: another group running at the same time may have set it first (023).
    return (await meta.get("deviceId")) ?? created;
  }

  /**
   * Moves this device's clock past the rows' stamps, before they can be seen: a day removed right
   * after it arrived then gets a later stamp than its record, even with a slow clock.
   */
  async function advanceClock(rows: readonly ReadingDayWire[]): Promise<void> {
    const latest = latestStamp(rows);
    if (latest === undefined) return;
    const stored = await meta.get("hlcState");
    const local = stored === undefined ? null : parseHlc(stored);
    await meta.set("hlcState", formatHlc(receiveHlc(local, latest, await deviceId(), now())));
  }

  return {
    collect: (ids) => collectQueuedRows(table, async () => ids),

    async applyRemote(rows) {
      await advanceClock(rows);
      await applyRemoteRows(table, rows);
    },

    async applyPushed(sent, answer) {
      await advanceClock(answer);
      await applyPushedRows(table, sent, answer);
    },
  };
}
