import {
  createBrowserPageLifecycle,
  createBrowserServiceWorkerUpdates,
} from "../adapters/browser/app-updates";
import {
  createAppUpdateWatcher,
  type AppUpdateWatcher,
} from "../application/app-updates/app-update-watcher";

let appUpdates: AppUpdateWatcher | undefined;

/**
 * The page's « nouvelle version » watcher, shared by the banner in AppShell. Building it touches
 * no browser API (the adapters read `navigator` and `document` only when called), so it is safe
 * during server rendering; the banner starts it once mounted.
 */
export function getAppUpdates(): AppUpdateWatcher {
  appUpdates ??= createAppUpdateWatcher({
    worker: createBrowserServiceWorkerUpdates(),
    page: createBrowserPageLifecycle(),
    clock: {
      now: () => Date.now(),
      setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
      clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
    },
  });
  return appUpdates;
}
