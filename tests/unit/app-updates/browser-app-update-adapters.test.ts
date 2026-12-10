import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createBrowserPageLifecycle,
  createBrowserServiceWorkerUpdates,
} from "@/adapters/browser/app-updates";

type Listeners = Map<string, Set<EventListener>>;

function eventTarget(listeners: Listeners) {
  return {
    addEventListener(type: string, listener: EventListener) {
      const set = listeners.get(type) ?? new Set<EventListener>();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener(type: string, listener: EventListener) {
      listeners.get(type)?.delete(listener);
    },
  };
}

function dispatch(listeners: Listeners, type: string): void {
  for (const listener of [...(listeners.get(type) ?? [])]) listener(new Event(type));
}

describe("browser service worker updates adapter", () => {
  const listeners: Listeners = new Map();
  const update = vi.fn(async () => {});
  const getRegistration = vi.fn(async () => ({ update }) as unknown);
  const container = {
    controller: null as object | null,
    getRegistration,
    ...eventTarget(listeners),
  };

  beforeEach(() => {
    listeners.clear();
    container.controller = null;
    update.mockReset();
    getRegistration.mockReset();
    getRegistration.mockImplementation(async () => ({ update }));
    vi.stubGlobal("navigator", { serviceWorker: container });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reports whether a worker controls the page", () => {
    const worker = createBrowserServiceWorkerUpdates();
    expect(worker.hasController()).toBe(false);
    container.controller = {};
    expect(worker.hasController()).toBe(true);
  });

  it("asks the registration to fetch the worker script again", async () => {
    await createBrowserServiceWorkerUpdates().checkForUpdate();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("does nothing when no worker is registered", async () => {
    getRegistration.mockResolvedValueOnce(undefined);
    await expect(createBrowserServiceWorkerUpdates().checkForUpdate()).resolves.toBeUndefined();
  });

  it("swallows a failed check (offline, server down)", async () => {
    update.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(createBrowserServiceWorkerUpdates().checkForUpdate()).resolves.toBeUndefined();
  });

  it("forwards controllerchange until unsubscribed", () => {
    const listener = vi.fn();
    const off = createBrowserServiceWorkerUpdates().onControllerChange(listener);
    dispatch(listeners, "controllerchange");
    expect(listener).toHaveBeenCalledTimes(1);

    off();
    dispatch(listeners, "controllerchange");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("is inert where service workers are unavailable", async () => {
    vi.stubGlobal("navigator", {});
    const worker = createBrowserServiceWorkerUpdates();
    expect(worker.hasController()).toBe(false);
    await expect(worker.checkForUpdate()).resolves.toBeUndefined();
    const off = worker.onControllerChange(vi.fn());
    expect(() => off()).not.toThrow();
  });
});

describe("browser page lifecycle adapter", () => {
  const listeners: Listeners = new Map();
  const doc = { visibilityState: "visible" as DocumentVisibilityState, ...eventTarget(listeners) };
  const reload = vi.fn();

  beforeEach(() => {
    listeners.clear();
    doc.visibilityState = "visible";
    reload.mockReset();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("location", { reload });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads and follows the page visibility", () => {
    const page = createBrowserPageLifecycle();
    expect(page.isVisible()).toBe(true);

    const listener = vi.fn();
    const off = page.onVisibilityChange(listener);
    doc.visibilityState = "hidden";
    dispatch(listeners, "visibilitychange");
    expect(listener).toHaveBeenLastCalledWith(false);
    expect(page.isVisible()).toBe(false);

    doc.visibilityState = "visible";
    dispatch(listeners, "visibilitychange");
    expect(listener).toHaveBeenLastCalledWith(true);

    off();
    dispatch(listeners, "visibilitychange");
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("reloads the page", () => {
    createBrowserPageLifecycle().reload();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("is inert during server rendering", () => {
    vi.stubGlobal("document", undefined);
    const page = createBrowserPageLifecycle();
    expect(page.isVisible()).toBe(true);
    const off = page.onVisibilityChange(vi.fn());
    expect(() => off()).not.toThrow();
  });
});
