/**
 * How the server repositories of one sync group write rows, so that a pull never misses one.
 *
 * A row takes its server time inside its transaction and becomes visible only at the COMMIT.
 * Without more, a pull reads a later row, moves the device's cursor past the one still being
 * committed, and that device never receives it.
 */
export interface PushTransactions<Tx> {
  /**
   * Runs one push of `userId`. The push is announced before `fn` starts, hence before any row
   * takes its server time, and until the transaction has committed or rolled back.
   */
  transaction<R>(userId: string, fn: (tx: Tx) => Promise<R>): Promise<R>;

  /**
   * Resolves once every push of `userId` in this group announced before the call has ended: what
   * they wrote is then visible. Pushes do not wait for each other, and other accounts and other
   * groups never wait.
   */
  settled(userId: string): Promise<void>;
}

/** A row read on the server with the time it was last written there (the pull cursor). */
export type ServerStamped<T> = T & { serverUpdatedAt: string };
