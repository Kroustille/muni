import type { SyncStatusState } from "@/composition/client";

/**
 * When the sync status line shows, and for how long (calm app: routine syncs stay silent).
 *
 * - « Synchronisation… » only appears once a run has lasted SYNCING_SHOW_DELAY_MS: the
 *   background syncs that finish sooner never show anything.
 * - « Hors ligne » and « Synchronisation en pause » appear at once and stay while true.
 * - Whatever appears stays at least MIN_VISIBLE_MS, so the line never flickers.
 */
export const SYNCING_SHOW_DELAY_MS = 1_000;
export const MIN_VISIBLE_MS = 1_500;

export type SyncStatusDisplay = {
  /** Last state the sync reported, and since when (ms). */
  readonly raw: SyncStatusState;
  readonly rawSince: number;
  /** What the screen shows (`idle`: nothing), and since when. */
  readonly shown: SyncStatusState;
  readonly shownSince: number;
};

export function createSyncStatusDisplay(now: number): SyncStatusDisplay {
  return { raw: "idle", rawSince: now, shown: "idle", shownSince: now };
}

/** What the raw state calls for right now, before the minimum time on screen applies. */
function target(display: SyncStatusDisplay, now: number): SyncStatusState {
  switch (display.raw) {
    case "offline":
    case "paused":
      return display.raw;
    case "syncing":
      // A run already on screen (or restarting while it is) keeps its line without a new delay.
      if (display.shown === "syncing") return "syncing";
      return now - display.rawSince >= SYNCING_SHOW_DELAY_MS ? "syncing" : "idle";
    default:
      return "idle";
  }
}

export function settleSyncStatusDisplay(display: SyncStatusDisplay, now: number): SyncStatusDisplay {
  const next = target(display, now);
  if (next === display.shown) return display;
  if (next === "idle" && now - display.shownSince < MIN_VISIBLE_MS) return display;
  return { ...display, shown: next, shownSince: now };
}

/** Records a state reported by the sync, then settles what shows. */
export function reportSyncStatus(
  display: SyncStatusDisplay,
  raw: SyncStatusState,
  now: number,
): SyncStatusDisplay {
  const recorded = raw === display.raw ? display : { ...display, raw, rawSince: now };
  return settleSyncStatusDisplay(recorded, now);
}

/** When the display may change without a new report (end of a delay or of a hold), or null. */
export function nextSyncStatusCheck(display: SyncStatusDisplay): number | null {
  const checks: number[] = [];
  if (display.raw === "syncing" && display.shown !== "syncing") {
    checks.push(display.rawSince + SYNCING_SHOW_DELAY_MS);
  }
  if (display.shown !== "idle" && display.shown !== display.raw) {
    checks.push(display.shownSince + MIN_VISIBLE_MS);
  }
  return checks.length === 0 ? null : Math.min(...checks);
}

export type SyncStatusDisplayStore = {
  subscribe(listener: () => void): () => void;
  /** The state on screen (`idle`: nothing). */
  shown(): SyncStatusState;
};

export type SyncStatusDisplayStoreDeps = {
  subscribeRaw: (
    listener: (state: SyncStatusState) => void,
  ) => Promise<() => void> | (() => void);
  now?: () => number;
};

/**
 * One timed display shared by every place that shows the status (bottom bar, sidebar), for
 * useSyncExternalStore. It listens to the sync only while one of them is mounted.
 */
export function createSyncStatusDisplayStore({
  subscribeRaw,
  now = () => Date.now(),
}: SyncStatusDisplayStoreDeps): SyncStatusDisplayStore {
  let display = createSyncStatusDisplay(now());
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let unsubscribeRaw: (() => void) | undefined;
  let connection = 0;

  function clearTimer(): void {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
  }

  function apply(next: SyncStatusDisplay): void {
    const before = display.shown;
    display = next;
    clearTimer();
    const at = nextSyncStatusCheck(display);
    if (at !== null) {
      timer = setTimeout(
        () => {
          timer = undefined;
          apply(settleSyncStatusDisplay(display, now()));
        },
        Math.max(0, at - now()),
      );
    }
    if (display.shown !== before) for (const listener of [...listeners]) listener();
  }

  function connect(): void {
    const current = ++connection;
    const subscription = subscribeRaw((state) => {
      if (current === connection) apply(reportSyncStatus(display, state, now()));
    });
    void Promise.resolve(subscription).then((off) => {
      if (current === connection) unsubscribeRaw = off;
      else off();
    });
  }

  function disconnect(): void {
    connection += 1;
    unsubscribeRaw?.();
    unsubscribeRaw = undefined;
    clearTimer();
    display = createSyncStatusDisplay(now());
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) connect();
      return () => {
        if (!listeners.delete(listener)) return;
        if (listeners.size === 0) disconnect();
      };
    },
    shown: () => display.shown,
  };
}
