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

  it("forwards controllerchange with the new controller's script until unsubscribed", () => {
    const listener = vi.fn();
    const off = createBrowserServiceWorkerUpdates().onControllerChange(listener);
    container.controller = { scriptURL: "https://muni.test/sw.js" };
    dispatch(listeners, "controllerchange");
    expect(listener).toHaveBeenCalledWith("https://muni.test/sw.js");

    container.controller = null;
    dispatch(listeners, "controllerchange");
    expect(listener).toHaveBeenLastCalledWith(null);

    off();
    dispatch(listeners, "controllerchange");
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("is inert where service workers are unavailable", async () => {
    vi.stubGlobal("navigator", {});
    const worker = createBrowserServiceWorkerUpdates();
    expect(worker.hasController()).toBe(false);
    await expect(worker.checkForUpdate()).resolves.toBeUndefined();
    expect(() => worker.onControllerChange(vi.fn())()).not.toThrow();
    expect(() => worker.onUpdateInstalled(vi.fn())()).not.toThrow();
  });
});

/** A registration whose workers move through their states by hand. */
function fakeRegistration() {
  const registrationListeners: Listeners = new Map();
  const registration = {
    active: { scriptURL: "https://muni.test/sw.js" } as object | null,
    installing: null as object | null,
    ...eventTarget(registrationListeners),
  };
  function startInstalling(scriptURL: string) {
    const workerListeners: Listeners = new Map();
    const worker = { scriptURL, state: "installing", ...eventTarget(workerListeners) };
    registration.installing = worker;
    return {
      worker,
      announce: () => dispatch(registrationListeners, "updatefound"),
      moveTo(state: string) {
        worker.state = state;
        dispatch(workerListeners, "statechange");
      },
      listenerCount: () => workerListeners.get("statechange")?.size ?? 0,
    };
  }
  return { registration, registrationListeners, startInstalling };
}

describe("browser service worker updates adapter: installed updates", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function setup() {
    const fake = fakeRegistration();
    vi.stubGlobal("navigator", {
      serviceWorker: { ready: Promise.resolve(fake.registration), ...eventTarget(new Map()) },
    });
    return fake;
  }

  const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  it("reports a newer worker once it is installed beside the active one", async () => {
    const fake = setup();
    const listener = vi.fn();
    createBrowserServiceWorkerUpdates().onUpdateInstalled(listener);
    await flush();

    const update = fake.startInstalling("https://muni.test/sw.js?v=2");
    update.announce();
    update.moveTo("installed");

    expect(listener).toHaveBeenCalledExactlyOnceWith("https://muni.test/sw.js?v=2");
    update.moveTo("activating");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(update.listenerCount()).toBe(0);
  });

  it("follows an install already under way when it starts listening", async () => {
    const fake = setup();
    const update = fake.startInstalling("https://muni.test/sw.js?v=2");
    const listener = vi.fn();
    createBrowserServiceWorkerUpdates().onUpdateInstalled(listener);
    await flush();

    update.moveTo("installed");

    expect(listener).toHaveBeenCalledWith("https://muni.test/sw.js?v=2");
  });

  it("ignores the very first install (no active worker) and failed installs", async () => {
    const fake = setup();
    fake.registration.active = null;
    const listener = vi.fn();
    createBrowserServiceWorkerUpdates().onUpdateInstalled(listener);
    await flush();

    const first = fake.startInstalling("https://muni.test/sw.js");
    first.announce();
    first.moveTo("installed");

    fake.registration.active = { scriptURL: "https://muni.test/sw.js" };
    const broken = fake.startInstalling("https://muni.test/sw.js?v=2");
    broken.announce();
    broken.moveTo("redundant");

    expect(listener).not.toHaveBeenCalled();
    expect(broken.listenerCount()).toBe(0);
  });

  it("stops reporting once unsubscribed, even before the registration is ready", async () => {
    const fake = setup();
    const listener = vi.fn();
    const off = createBrowserServiceWorkerUpdates().onUpdateInstalled(listener);
    off();
    await flush();

    const update = fake.startInstalling("https://muni.test/sw.js?v=2");
    update.announce();
    update.moveTo("installed");

    expect(listener).not.toHaveBeenCalled();
    expect(fake.registrationListeners.get("updatefound")?.size ?? 0).toBe(0);
  });

  it("stops following an install under way once unsubscribed", async () => {
    const fake = setup();
    const listener = vi.fn();
    const off = createBrowserServiceWorkerUpdates().onUpdateInstalled(listener);
    await flush();
    const update = fake.startInstalling("https://muni.test/sw.js?v=2");
    update.announce();

    off();
    update.moveTo("installed");

    expect(listener).not.toHaveBeenCalled();
    expect(fake.registrationListeners.get("updatefound")?.size ?? 0).toBe(0);
  });
});

describe("browser service worker updates adapter: build check", () => {
  const PAGE_SCRIPTS = [
    "https://muni.test/_next/static/chunks/webpack-aaa111.js",
    "https://muni.test/_next/static/chunks/app/(app)/items/%5Bid%5D/page-bbb222.js",
    "https://muni.test/_next/static/chunks/app/(app)/lists/[type]/page-ccc333.js",
    "https://cdn.example/other.js",
    "",
  ];
  const NEXT_BUILD_SW =
    "self.__SW_MANIFEST=[{'revision':null,'url':'/_next/static/chunks/webpack-aaa111.js'}," +
    "{'revision':null,'url':'/_next/static/chunks/app/(app)/items/%5Bid%5D/page-bbb222.js'}," +
    "{'revision':null,'url':'/_next/static/chunks/app/(app)/lists/%5Btype%5D/page-ccc333.js'}]";
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response(NEXT_BUILD_SW));
    vi.stubGlobal("navigator", { serviceWorker: { ...eventTarget(new Map()) } });
    vi.stubGlobal("location", { origin: "https://muni.test" });
    vi.stubGlobal("document", { scripts: PAGE_SCRIPTS.map((src) => ({ src })) });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("recognises a worker whose precache lists every script of the page", async () => {
    const worker = createBrowserServiceWorkerUpdates();
    await expect(worker.isBuildOfThisPage("https://muni.test/sw.js")).resolves.toBe(true);

    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.pathname).toBe("/sw.js");
    expect(url.searchParams.has("muni-build-check")).toBe(true);
    expect(init.cache).toBe("no-store");
  });

  it("tells a worker of another build apart", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("self.__SW_MANIFEST=[{'url':'/_next/static/chunks/webpack-zzz999.js'}]"),
    );
    await expect(
      createBrowserServiceWorkerUpdates().isBuildOfThisPage("https://muni.test/sw.js?v=2"),
    ).resolves.toBe(false);
    const [url] = fetchMock.mock.calls[0] as [URL];
    expect(url.searchParams.get("v")).toBe("2");
  });

  it("cannot tell when the script is unreachable or the page has no build scripts", async () => {
    const worker = createBrowserServiceWorkerUpdates();
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(worker.isBuildOfThisPage("https://muni.test/sw.js")).resolves.toBeNull();

    fetchMock.mockResolvedValueOnce(new Response("", { status: 404 }));
    await expect(worker.isBuildOfThisPage("https://muni.test/sw.js")).resolves.toBeNull();

    vi.stubGlobal("document", { scripts: [{ src: "https://cdn.example/other.js" }] });
    await expect(worker.isBuildOfThisPage("https://muni.test/sw.js")).resolves.toBeNull();

    vi.stubGlobal("document", undefined);
    await expect(worker.isBuildOfThisPage("https://muni.test/sw.js")).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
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
