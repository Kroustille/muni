/** What one row becomes once a server row arrives: the row to store, still queued or not. */
export type RemoteRowResolution<T> = { row: T; queued: boolean };

/**
 * A synced local store that writes server rows in the transaction that reads the local row, so no
 * local write lands between the two (a sync answer can arrive while the person edits that row).
 */
export type RemoteRowStore<T> = {
  /**
   * Reads row `id`, then stores what `resolve` returns and queues it for a push (`queued`) or
   * takes it out of the outbox. `resolve` runs inside the transaction: it must be synchronous.
   * Listeners hear only of a row that changed, never of one received again as it is.
   */
  resolveRemote(
    id: string,
    resolve: (local: T | undefined) => RemoteRowResolution<T>,
  ): Promise<void>;
};
