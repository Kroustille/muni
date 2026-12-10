/**
 * Ports of the « nouvelle version » banner. An installed PWA left open in the background keeps
 * running the code it loaded until a full reload, so the shell asks the browser to look for a
 * new service worker and offers to reload once one takes over.
 */

export type Unsubscribe = () => void;

/** The page's service worker container (`navigator.serviceWorker`). */
export interface ServiceWorkerUpdates {
  /** A service worker controls this page right now. */
  hasController(): boolean;
  /** Asks the browser to fetch the worker script again. Never rejects (offline, no worker). */
  checkForUpdate(): Promise<void>;
  /** Another worker took control of this page (`controllerchange`), with its script URL. */
  onControllerChange(listener: (scriptURL: string | null) => void): Unsubscribe;
  /**
   * A newer worker finished installing beside the active one. With skipWaiting it takes over
   * right after; while the active worker is still busy it waits, and this is the only sign.
   */
  onUpdateInstalled(listener: (scriptURL: string) => void): Unsubscribe;
  /**
   * Whether the worker script at `scriptURL` was built from the code this page runs (its
   * precache lists every script of the page). Null when it cannot tell (offline…).
   */
  isBuildOfThisPage(scriptURL: string): Promise<boolean | null>;
}

/** The document: visibility and full reload. */
export interface PageLifecycle {
  isVisible(): boolean;
  onVisibilityChange(listener: (visible: boolean) => void): Unsubscribe;
  /** Full reload, so the page runs the new version. Local data stays in IndexedDB. */
  reload(): void;
}

/** Wall clock and timers of the update checks (fake in unit tests). */
export interface UpdateCheckClock {
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}
