import type { StoreNames } from "idb";

import type { PendingWriteCounter } from "@/application/ports/pending-writes";

import type { MuniDb, MuniDbSchema } from "./db";

type StoreName = StoreNames<MuniDbSchema>;

/**
 * Each synced store queues its unsent writes in an outbox store ("outbox" for items,
 * "quoteOutbox", "souvenirOutbox"…): a store added later is counted without a change here.
 */
export function isOutboxStore(name: string): boolean {
  return name === "outbox" || name.endsWith("Outbox");
}

/** Local writes not yet acknowledged by the server: one per row waiting in an outbox. */
export function createIndexedDbPendingWriteCounter(db: MuniDb): PendingWriteCounter {
  return {
    async countPendingWrites(): Promise<number> {
      const outboxes = [...db.objectStoreNames].filter(isOutboxStore) as StoreName[];
      if (outboxes.length === 0) return 0;
      const tx = db.transaction(outboxes, "readonly");
      const counts = await Promise.all(outboxes.map((name) => tx.objectStore(name).count()));
      await tx.done;
      return counts.reduce((sum, count) => sum + count, 0);
    },
  };
}
