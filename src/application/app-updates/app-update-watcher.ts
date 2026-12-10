import type {
  PageLifecycle,
  ServiceWorkerUpdates,
  Unsubscribe,
  UpdateCheckClock,
} from "../ports/app-updates";

/** A page coming back to the foreground checks for a new version at most this often. */
export const UPDATE_CHECK_THROTTLE_MS = 15 * 60_000;
/** A page that stays visible checks this long after its last check. */
export const UPDATE_CHECK_INTERVAL_MS = 60 * 60_000;

/**
 * `current`: this page runs the latest version it knows of. `ready`: a new version took over,
 * the page should offer a reload. `dismissed`: the user chose « Plus tard » for this session.
 */
export type AppUpdateState = "current" | "ready" | "dismissed";

export type AppUpdateWatcher = {
  /** Listens to the browser and schedules the checks. Idempotent. */
  start(): void;
  /** Stops listening and clears the timer; the state is kept. Idempotent. */
  stop(): void;
  state(): AppUpdateState;
  subscribe(listener: () => void): Unsubscribe;
  /** Hides the offer for the rest of this page's life. */
  dismiss(): void;
  /** Reloads the page on the new version; only ever on the user's request. */
  reload(): void;
};

export type AppUpdateWatcherDeps = {
  worker: ServiceWorkerUpdates;
  page: PageLifecycle;
  clock: UpdateCheckClock;
};

/**
 * Watches for a new deployed version while the app stays open.
 *
 * With `skipWaiting` + `clientsClaim`, a new worker takes control of open pages at once and
 * `controllerchange` fires. The very first install fires it too, on a page nothing controlled:
 * that page already runs the current code, so a change only counts when a worker controlled
 * the page before it. The first install still counts as control, so a later deploy is offered.
 */
export function createAppUpdateWatcher({
  worker,
  page,
  clock,
}: AppUpdateWatcherDeps): AppUpdateWatcher {
  const listeners = new Set<() => void>();
  let state: AppUpdateState = "current";
  let running = false;
  let controlled = false;
  let lastCheckAt = 0;
  let timer: unknown = null;
  let unsubscribers: Unsubscribe[] = [];

  function notify(): void {
    for (const listener of [...listeners]) listener();
  }

  function cancelTimer(): void {
    if (timer === null) return;
    clock.clearTimeout(timer);
    timer = null;
  }

  function check(): void {
    lastCheckAt = clock.now();
    worker.checkForUpdate().catch(() => undefined);
  }

  /** Next periodic check, an hour after the last one, while visible and nothing is pending. */
  function scheduleNextCheck(): void {
    cancelTimer();
    if (!running || state !== "current" || !page.isVisible()) return;
    const delay = Math.max(0, lastCheckAt + UPDATE_CHECK_INTERVAL_MS - clock.now());
    timer = clock.setTimeout(() => {
      timer = null;
      check();
      scheduleNextCheck();
    }, delay);
  }

  function onVisibilityChange(visible: boolean): void {
    if (!visible) {
      cancelTimer();
      return;
    }
    if (state !== "current") return;
    if (clock.now() - lastCheckAt >= UPDATE_CHECK_THROTTLE_MS) check();
    scheduleNextCheck();
  }

  function onControllerChange(): void {
    const wasControlled = controlled;
    controlled = worker.hasController();
    if (!wasControlled || state !== "current") return;
    state = "ready";
    cancelTimer();
    notify();
  }

  return {
    start() {
      if (running) return;
      running = true;
      controlled = worker.hasController();
      // The browser itself checks the worker script when the page loads or navigates.
      lastCheckAt = clock.now();
      unsubscribers = [
        worker.onControllerChange(onControllerChange),
        page.onVisibilityChange(onVisibilityChange),
      ];
      scheduleNextCheck();
    },
    stop() {
      running = false;
      for (const unsubscribe of unsubscribers) unsubscribe();
      unsubscribers = [];
      cancelTimer();
    },
    state: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dismiss() {
      if (state !== "ready") return;
      state = "dismissed";
      notify();
    },
    reload() {
      page.reload();
    },
  };
}
