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

/**
 * 023 FR-001: what the device alone says at launch. `local`: it holds the account and no sign-in
 * just happened, so the app shows its data at once. `needs-server`: a first sign-in, a sign-out
 * left nobody, or a sign-in just happened (maybe with another account): wait for `confirm()`.
 */
export type LocalOpenResult = { status: "local"; userId: string } | { status: "needs-server" };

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
  /** Reads the device only, never the network (023 FR-001). */
  openLocal(): Promise<LocalOpenResult>;
  /**
   * The server's word on this device's account (`GET /api/auth/session`): same account, expired,
   * another account (wipe and restart) or unreachable. Sync may start only after it (023 FR-003).
   */
  confirm(): Promise<OpenResult>;
  /** A sign-in is under way: the next open waits for `confirm()` (023 sign-in mark). */
  noteSignIn(): Promise<void>;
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
export function settledWithin(task: () => Promise<unknown>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    Promise.resolve().then(task).then(done, done);
  });
}

/** The check's outcome, and whether the server itself answered (offline and unreachable did not). */
type Checked = { result: OpenResult; answered: boolean };

export function createSessionUseCases(deps: SessionUseCasesDeps): SessionUseCases {
  const { gateway, meta, connectivity, localData, pendingWrites, sync } = deps;
  /** The last `confirm()`: sign-out pushes nothing before it has said whose device this is. */
  let confirming: Promise<OpenResult> | undefined;

  /**
   * The device holds another account's data (or data a former sign-out left behind): it must
   * be neither shown to nor pushed into the account that just signed in.
   */
  async function restartClean(): Promise<Checked> {
    await localData.wipeLocalData("reload");
    return { result: { status: "restarting" }, answered: true };
  }

  async function check(): Promise<Checked> {
    const storedUserId = await meta.get("userId");

    if (!storedUserId) {
      if (!connectivity.isOnline()) {
        return { result: { status: "sign-in-required", offline: true }, answered: false };
      }
      try {
        const session = await gateway.currentSession();
        if (session.status === "authenticated") {
          // A blank (not missing) userId is what sign-out used to leave next to the data.
          if (storedUserId === "") return restartClean();
          await meta.set("userId", session.session.userId);
          return {
            result: { status: "ready", userId: session.session.userId, reauthRequired: false },
            answered: true,
          };
        }
        return { result: { status: "sign-in-required", offline: false }, answered: true };
      } catch (error) {
        if (isUnreachable(error)) {
          return { result: { status: "sign-in-required", offline: true }, answered: false };
        }
        throw error;
      }
    }

    const offlineReady: Checked = {
      result: { status: "ready", userId: storedUserId, reauthRequired: false },
      answered: false,
    };
    if (!connectivity.isOnline()) return offlineReady;

    try {
      const session = await gateway.currentSession();
      if (session.status === "authenticated") {
        if (session.session.userId !== storedUserId) return restartClean();
        return {
          result: { status: "ready", userId: storedUserId, reauthRequired: false },
          answered: true,
        };
      }
      return {
        result: { status: "ready", userId: storedUserId, reauthRequired: true },
        answered: true,
      };
    } catch (error) {
      if (isUnreachable(error)) return offlineReady;
      throw error;
    }
  }

  async function confirmOnce(): Promise<OpenResult> {
    const { result, answered } = await check();
    // The mark goes once the server answered; on a restart it leaves with the wiped database.
    // Unanswered (offline, unreachable), it stays: the next open asks the server again.
    if (answered && result.status !== "restarting") {
      await meta.set("signInPending", "").catch(() => undefined);
    }
    return result;
  }

  return {
    async openLocal(): Promise<LocalOpenResult> {
      const [userId, signInPending] = await Promise.all([
        meta.get("userId"),
        meta.get("signInPending"),
      ]);
      if (!userId || signInPending === "1") return { status: "needs-server" };
      return { status: "local", userId };
    },

    confirm(): Promise<OpenResult> {
      confirming = confirmOnce();
      return confirming;
    },

    async noteSignIn(): Promise<void> {
      await meta.set("signInPending", "1");
    },

    /**
     * Push, count, decide: the wipe deletes every write the server has not received, so it
     * only runs once they all reached it or the person accepted losing them.
     */
    async signOut({ discardUnsynced = false }: SignOutOptions = {}): Promise<SignOutResult> {
      // 023 FR-003: on a local open, the check may still be on its way. Another account found
      // there restarts the device clean: nothing of this one may be pushed, nothing is left to do.
      const opened = await confirming?.catch(() => undefined);
      if (opened?.status === "restarting") return new Promise<never>(() => {});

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
