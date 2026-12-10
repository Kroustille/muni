/**
 * Local writes the server has not acknowledged yet: the rows waiting in the sync outboxes.
 * Signing out wipes the device, so it first pushes them and counts what is left: an edit is
 * never lost without the person being told.
 */
export interface PendingWriteCounter {
  /** Rows waiting in every synced store's outbox (items, quotes, souvenirs, goals…). */
  countPendingWrites(): Promise<number>;
}

export interface SyncFlusher {
  /**
   * Pushes the pending local writes now through the regular sync run (after any run already in
   * progress) and resolves when that run ends, whatever it achieved.
   */
  flushPendingWrites(): Promise<void>;
}
