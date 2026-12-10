import type { PageLifecycle, ServiceWorkerUpdates } from "@/application/ports/app-updates";

function serviceWorkerContainer(): ServiceWorkerContainer | null {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  return navigator.serviceWorker ?? null;
}

/** `navigator.serviceWorker`, registered by @serwist/next; inert where workers are unavailable. */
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
      const notify = () => listener();
      container.addEventListener("controllerchange", notify);
      return () => container.removeEventListener("controllerchange", notify);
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
