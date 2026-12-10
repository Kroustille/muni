import type { AuthGateway } from "./ports/auth-gateway";
import type { Connectivity } from "./ports/connectivity";
import type { MetaStore } from "./ports/item-repository";
import type { LocalDataWiper } from "./ports/local-data-wiper";
import type { PendingWriteCounter, SyncFlusher } from "./ports/pending-writes";

/** How long sign-out waits for the last push before asking what to do with the rest. */
export const SIGN_OUT_FLUSH_TIMEOUT_MS = 10_000;

export type OpenResult =
  | { status: "sign-in-required"; offline: boolean }
  | { status: "ready"; userId: string; reauthRequired: boolean }
  /** Another account signed in on this device: local data was wiped, the app restarts. */
  | { status: "restarting" };

export type SignOutOptions = {
  /** The person confirmed that the writes the server never received may be lost. */
  discardUnsynced?: boolean;
};

export type SignOutResult =
  /** Server session ended and device wiped: the app restarts at /sign-in. */
  | { status: "signed-out" }
  /** Online, but `pending` writes could not be pushed: still signed in, nothing wiped. */
  | { status: "unsynced"; pending: number }
  /**
   * The server cannot be reached, so its session cannot end (and a local-only wipe would sign
   * the same account back in on the next open): still signed in, nothing wiped.
   */
  | { status: "offline"; pending: number };

export type SessionUseCases = {
  open(): Promise<OpenResult>;
  signOut(options?: SignOutOptions): Promise<SignOutResult>;
};

export type SessionUseCasesDeps = {
  gateway: AuthGateway;
  meta: MetaStore;
  connectivity: Connectivity;
  localData: LocalDataWiper;
  pendingWrites: PendingWriteCounter;
  sync: SyncFlusher;
};

function isUnreachable(error: unknown): boolean {
  return error instanceof Error;
}

/** Resolves when `task` settles or after `ms`, whichever comes first; never rejects. */
function settledWithin(task: () => Promise<void>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    Promise.resolve().then(task).then(done, done);
  });
}

export function createSessionUseCases(deps: SessionUseCasesDeps): SessionUseCases {
  const { gateway, meta, connectivity, localData, pendingWrites, sync } = deps;

  /**
   * The device holds another account's data (or data a former sign-out left behind): it must
   * be neither shown to nor pushed into the account that just signed in.
   */
  async function restartClean(): Promise<OpenResult> {
    await localData.wipeLocalData("reload");
    return { status: "restarting" };
  }

  return {
    async open(): Promise<OpenResult> {
      const storedUserId = await meta.get("userId");

      if (!storedUserId) {
        if (!connectivity.isOnline()) {
          return { status: "sign-in-required", offline: true };
        }
        try {
          const session = await gateway.currentSession();
          if (session.status === "authenticated") {
            // A blank (not missing) userId is what sign-out used to leave next to the data.
            if (storedUserId === "") return restartClean();
            await meta.set("userId", session.session.userId);
            return {
              status: "ready",
              userId: session.session.userId,
              reauthRequired: false,
            };
          }
          return { status: "sign-in-required", offline: false };
        } catch (error) {
          if (isUnreachable(error)) {
            return { status: "sign-in-required", offline: true };
          }
          throw error;
        }
      }

      if (!connectivity.isOnline()) {
        return { status: "ready", userId: storedUserId, reauthRequired: false };
      }

      try {
        const session = await gateway.currentSession();
        if (session.status === "authenticated") {
          if (session.session.userId !== storedUserId) return restartClean();
          return { status: "ready", userId: storedUserId, reauthRequired: false };
        }
        return { status: "ready", userId: storedUserId, reauthRequired: true };
      } catch (error) {
        if (isUnreachable(error)) {
          return { status: "ready", userId: storedUserId, reauthRequired: false };
        }
        throw error;
      }
    },

    /**
     * Push, count, decide: the wipe deletes every write the server has not received, so it
     * only runs once they all reached it or the person accepted losing them.
     */
    async signOut({ discardUnsynced = false }: SignOutOptions = {}): Promise<SignOutResult> {
      if (!connectivity.isOnline()) {
        return { status: "offline", pending: await pendingWrites.countPendingWrites() };
      }
      if (!discardUnsynced) {
        // Whatever the run achieved (offline, server error, timeout), the count tells.
        await settledWithin(() => sync.flushPendingWrites(), SIGN_OUT_FLUSH_TIMEOUT_MS);
        const pending = await pendingWrites.countPendingWrites();
        if (pending > 0) return { status: "unsynced", pending };
      }
      try {
        await gateway.signOut();
      } catch (error) {
        if (!isUnreachable(error)) throw error;
        return { status: "offline", pending: await pendingWrites.countPendingWrites() };
      }
      await meta.set("userId", "");
      await localData.wipeLocalData("sign-in");
      return { status: "signed-out" };
    },
  };
}
