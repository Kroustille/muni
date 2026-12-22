/** The server times of one sync group: the pull cursor is made of them. */
export type ServerClock = {
  /**
   * The server time of one written row. Strictly increasing: rows of one batch never share a
   * cursor value, so a page boundary never falls between two rows stamped alike (the cursor
   * compares with `>`).
   */
  nextStamp(): string;
  /**
   * A time just before now. Stamps taken later are all after it, here and in any other process
   * whose clock agrees with this one: hence the current time and not the last stamp, which may
   * run ahead of it in a large batch, and hence the millisecond, which both may read.
   */
  horizon(): string;
  /**
   * Resolves once the horizon has reached every stamp given so far; a push awaits it before it
   * answers. A large batch takes stamps faster than one per millisecond, and the device pulls
   * right after: it would read its own rows beyond the horizon, page after page.
   */
  catchUp(): Promise<void>;
};

/** Further ahead than this, it is not a batch: the host's clock went back. Waiting is pointless. */
const MAX_CATCH_UP_MS = 1_000;

const sleepFor = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createServerClock(
  now: () => Date,
  sleep: (ms: number) => Promise<void> = sleepFor,
): ServerClock {
  // Never goes back, even when the host's clock does.
  let lastMs = 0;
  return {
    nextStamp() {
      lastMs = Math.max(now().getTime(), lastMs + 1);
      return new Date(lastMs).toISOString();
    },
    horizon() {
      const nowMs = now().getTime();
      lastMs = Math.max(nowMs, lastMs);
      return new Date(nowMs - 1).toISOString();
    },
    async catchUp() {
      const aheadMs = lastMs + 1 - now().getTime();
      if (aheadMs > 0 && aheadMs <= MAX_CATCH_UP_MS) await sleep(aheadMs);
    },
  };
}
