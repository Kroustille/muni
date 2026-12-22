/**
 * How the server repositories of one sync group write rows, so that a pull never misses one.
 *
 * A row takes its server time inside its transaction and becomes visible only at the COMMIT.
 * Without more, a pull reads a later row, moves the device's cursor past the one still being
 * committed, and that device never receives it.
 */
export interface PushTransactions<Tx> {
  /**
   * Runs one push of `userId`, alone in this group: `fn` starts, hence stamps its rows, once the
   * account's previous push has ended. Two devices creating the same row at once (its id comes
   * from its content) therefore merge: the second finds the row of the first.
   */
  transaction<R>(userId: string, fn: (tx: Tx) => Promise<R>): Promise<R>;

  /**
   * Resolves once every push of `userId` in this group that had started before the call has ended:
   * what it wrote is then visible. Other accounts and other groups never wait.
   */
  settled(userId: string): Promise<void>;
}

/** A row read on the server with the time it was last written there (the pull cursor). */
export type ServerStamped<T> = T & { serverUpdatedAt: string };
