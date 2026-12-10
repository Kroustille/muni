/**
 * Where the app restarts once the device holds no account data: the sign-in screen after a
 * sign-out, or the current page reloaded for the account that just signed in.
 */
export type LocalDataRestart = "sign-in" | "reload";

/**
 * Removes every trace of the previous account from this device (shared-device hygiene):
 * local databases, runtime caches and account keys in Web Storage. The app shell precache
 * and device preferences (theme) stay. The browser adapter then restarts the app on a clean
 * state, so in-memory stores never outlive the data they mirror.
 */
export interface LocalDataWiper {
  wipeLocalData(then: LocalDataRestart): Promise<void>;
}
