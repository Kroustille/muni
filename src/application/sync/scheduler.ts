import type { Connectivity } from "../ports/connectivity";

export const SYNC_INTERVAL_MS = 60_000;
export const LOCAL_WRITE_DEBOUNCE_MS = 2_000;

export type SyncSchedulerDocument = Pick<
  Document,
  "visibilityState" | "addEventListener" | "removeEventListener"
>;

/** Minimum time between the end of a run and a run started by a window focus. */
export const FOCUS_MIN_GAP_MS = 5_000;

export type SyncSchedulerWindow = Pick<Window, "addEventListener" | "removeEventListener">;

export type SyncSchedulerDeps = {
  connectivity: Connectivity;
  runSync: () => void | Promise<void>;
  document?: SyncSchedulerDocument;
  window?: SyncSchedulerWindow;
  now?: () => number;
};

export type SyncScheduler = {
  start(): void;
  stop(): void;
  pause(): void;
  resume(): void;
  notifyLocalWrite(): void;
};

export function createSyncScheduler({
  connectivity,
  runSync,
  document: documentRef,
  window: windowRef,
  now = Date.now,
}: SyncSchedulerDeps): SyncScheduler {
  let started = false;
  let paused = false;
  let intervalId: ReturnType<typeof setInterval> | undefined;
  let debounceId: ReturnType<typeof setTimeout> | undefined;
  let unsubscribeConnectivity: (() => void) | undefined;
  let visibilityHandler: (() => void) | undefined;
  let focusHandler: (() => void) | undefined;
  let running = false;
  let lastRunEndedAt = Number.NEGATIVE_INFINITY;

  const doc =
    documentRef ??
    (typeof document !== "undefined"
      ? (document as SyncSchedulerDocument)
      : undefined);

  const win =
    windowRef ??
    (typeof window !== "undefined" ? (window as SyncSchedulerWindow) : undefined);

  function triggerSync(): void {
    if (!started || paused || !connectivity.isOnline()) return;
    running = true;
    const end = () => {
      running = false;
      lastRunEndedAt = now();
    };
    let result: void | Promise<void>;
    try {
      result = runSync();
    } catch (error) {
      end();
      throw error;
    }
    void Promise.resolve(result).then(end, end);
  }

  /** Focus often follows a visibility change: skip it while a run is in flight or just ended. */
  function triggerSyncOnFocus(): void {
    if (running || now() - lastRunEndedAt < FOCUS_MIN_GAP_MS) return;
    triggerSync();
  }

  function scheduleDebouncedSync(): void {
    if (debounceId !== undefined) clearTimeout(debounceId);
    debounceId = setTimeout(() => {
      debounceId = undefined;
      triggerSync();
    }, LOCAL_WRITE_DEBOUNCE_MS);
  }

  function clearTimers(): void {
    if (intervalId !== undefined) {
      clearInterval(intervalId);
      intervalId = undefined;
    }
    if (debounceId !== undefined) {
      clearTimeout(debounceId);
      debounceId = undefined;
    }
  }

  return {
    start() {
      if (started) return;
      started = true;

      unsubscribeConnectivity = connectivity.onChange((online) => {
        if (online) triggerSync();
      });

      if (doc !== undefined) {
        visibilityHandler = () => {
          if (doc.visibilityState === "visible") triggerSync();
        };
        doc.addEventListener("visibilitychange", visibilityHandler);
      }

      if (win !== undefined) {
        focusHandler = triggerSyncOnFocus;
        win.addEventListener("focus", focusHandler);
      }

      intervalId = setInterval(() => triggerSync(), SYNC_INTERVAL_MS);

      if (connectivity.isOnline()) triggerSync();
    },

    stop() {
      if (!started) return;
      started = false;
      paused = false;
      clearTimers();
      unsubscribeConnectivity?.();
      unsubscribeConnectivity = undefined;
      if (doc !== undefined && visibilityHandler !== undefined) {
        doc.removeEventListener("visibilitychange", visibilityHandler);
        visibilityHandler = undefined;
      }
      if (win !== undefined && focusHandler !== undefined) {
        win.removeEventListener("focus", focusHandler);
        focusHandler = undefined;
      }
    },

    pause() {
      paused = true;
      clearTimers();
    },

    resume() {
      paused = false;
      if (started && intervalId === undefined) {
        intervalId = setInterval(() => triggerSync(), SYNC_INTERVAL_MS);
      }
    },

    notifyLocalWrite() {
      if (!started || paused || !connectivity.isOnline()) return;
      scheduleDebouncedSync();
    },
  };
}
