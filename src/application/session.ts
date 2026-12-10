import type { AuthGateway } from "./ports/auth-gateway";
import type { Connectivity } from "./ports/connectivity";
import type { MetaStore } from "./ports/item-repository";
import type { LocalDataWiper } from "./ports/local-data-wiper";

export type OpenResult =
  | { status: "sign-in-required"; offline: boolean }
  | { status: "ready"; userId: string; reauthRequired: boolean }
  /** Another account signed in on this device: local data was wiped, the app restarts. */
  | { status: "restarting" };

export type SessionUseCases = {
  open(): Promise<OpenResult>;
  signOut(): Promise<void>;
};

export type SessionUseCasesDeps = {
  gateway: AuthGateway;
  meta: MetaStore;
  connectivity: Connectivity;
  localData: LocalDataWiper;
};

function isUnreachable(error: unknown): boolean {
  return error instanceof Error;
}

export function createSessionUseCases(deps: SessionUseCasesDeps): SessionUseCases {
  const { gateway, meta, connectivity, localData } = deps;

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

    async signOut(): Promise<void> {
      await gateway.signOut();
      await meta.set("userId", "");
      await localData.wipeLocalData("sign-in");
    },
  };
}
