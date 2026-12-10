import type { PageLifecycle, ServiceWorkerUpdates } from "@/application/ports/app-updates";

/** Where Next serves the page's build scripts (content-hashed, precached by the worker). */
const BUILD_SCRIPTS_PREFIX = "/_next/static/";

function serviceWorkerContainer(): ServiceWorkerContainer | null {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  return navigator.serviceWorker ?? null;
}

/** Paths of the build scripts this page runs (initial and lazily loaded chunks). */
function pageBuildScripts(): string[] {
  if (typeof document === "undefined" || typeof location === "undefined") return [];
  const paths = new Set<string>();
  for (const script of Array.from(document.scripts)) {
    if (!script.src) continue;
    const url = new URL(script.src, location.origin);
    if (url.origin === location.origin && url.pathname.startsWith(BUILD_SCRIPTS_PREFIX)) {
      paths.add(url.pathname);
    }
  }
  return [...paths];
}

/** Precache manifests store chunk paths URL-encoded (`%5Bid%5D`); script tags may not. */
function spellings(path: string): string[] {
  try {
    const decoded = decodeURI(path);
    return [path, decoded, encodeURI(decoded)];
  } catch {
    return [path];
  }
}

/**
 * `navigator.serviceWorker`, registered by @serwist/next; inert where workers are unavailable.
 * The worker script embeds its precache manifest, i.e. every build script of its version, which
 * tells whether a new worker brings code this page does not run.
 */
export function createBrowserServiceWorkerUpdates(): ServiceWorkerUpdates {
  return {
    hasController() {
      return serviceWorkerContainer()?.controller != null;
    },
    async checkForUpdate() {
      const container = serviceWorkerContainer();
      if (container === null) return;
      try {
        const registration = await container.getRegistration();
        await registration?.update();
      } catch {
        // Offline or server unreachable: the next check tries again.
      }
    },
    onControllerChange(listener) {
      const container = serviceWorkerContainer();
      if (container === null) return () => {};
      const notify = () => listener(container.controller?.scriptURL ?? null);
      container.addEventListener("controllerchange", notify);
      return () => container.removeEventListener("controllerchange", notify);
    },
    onUpdateInstalled(listener) {
      const container = serviceWorkerContainer();
      if (container === null) return () => {};
      let stopped = false;
      let registration: ServiceWorkerRegistration | null = null;
      const followed = new Map<ServiceWorker, () => void>();

      const follow = () => {
        const worker = registration?.installing;
        if (!worker || followed.has(worker)) return;
        const onStateChange = () => {
          if (worker.state === "installing") return;
          worker.removeEventListener("statechange", onStateChange);
          followed.delete(worker);
          // "installed" = waiting beside the active worker; the first install has none.
          const active = registration?.active;
          if (worker.state === "installed" && active && active !== worker) {
            listener(worker.scriptURL);
          }
        };
        followed.set(worker, onStateChange);
        worker.addEventListener("statechange", onStateChange);
      };

      void container.ready.then((ready) => {
        if (stopped) return;
        registration = ready;
        ready.addEventListener("updatefound", follow);
        follow();
      });

      return () => {
        stopped = true;
        registration?.removeEventListener("updatefound", follow);
        for (const [worker, onStateChange] of followed) {
          worker.removeEventListener("statechange", onStateChange);
        }
        followed.clear();
      };
    },
    async isBuildOfThisPage(scriptURL) {
      const scripts = pageBuildScripts();
      if (scripts.length === 0) return null;
      try {
        // A unique URL, so no cache (HTTP or the worker's own) answers with an older script.
        const url = new URL(scriptURL, location.origin);
        url.searchParams.set("muni-build-check", String(Date.now()));
        const response = await fetch(url, { cache: "no-store" });
        if (!response.ok) return null;
        const source = await response.text();
        return scripts.every((path) =>
          spellings(path).some((spelling) => source.includes(spelling)),
        );
      } catch {
        return null;
      }
    },
  };
}

export function createBrowserPageLifecycle(): PageLifecycle {
  return {
    isVisible() {
      return typeof document === "undefined" || document.visibilityState !== "hidden";
    },
    onVisibilityChange(listener) {
      if (typeof document === "undefined") return () => {};
      const notify = () => listener(document.visibilityState !== "hidden");
      document.addEventListener("visibilitychange", notify);
      return () => document.removeEventListener("visibilitychange", notify);
    },
    reload() {
      location.reload();
    },
  };
}
