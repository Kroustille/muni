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
 * `controllerchange` fires. Two cases fire it on a page that already runs the current code:
 * - the very first install, on a page nothing controlled: a change only counts when a worker
 *   controlled the page before it (the first install then counts as control, so a later deploy
 *   is offered);
 * - a cold start after a deploy: the page loads the new code from the network, then the
 *   browser's own update check installs the new worker, which takes over. So the new worker's
 *   build is compared with the page's before anything is offered.
 * A newer worker that stays waiting (the active one still busy) is offered as soon as it is
 * installed, with the same build check: the reload loads the new code either way.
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

  /** Offers the reload unless the new worker was built from this page's own code. */
  async function offerIfNewerBuild(scriptURL: string): Promise<void> {
    if (state !== "current") return;
    const sameBuild = await worker.isBuildOfThisPage(scriptURL).catch(() => null);
    if (sameBuild === true || state !== "current") return;
    state = "ready";
    cancelTimer();
    notify();
  }

  function onControllerChange(scriptURL: string | null): void {
    const wasControlled = controlled;
    controlled = worker.hasController();
    if (!wasControlled || scriptURL === null) return;
    void offerIfNewerBuild(scriptURL);
  }

  function onUpdateInstalled(scriptURL: string): void {
    void offerIfNewerBuild(scriptURL);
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
        worker.onUpdateInstalled(onUpdateInstalled),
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
