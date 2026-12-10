import { describe, expect, it, vi } from "vitest";

import {
  createAppUpdateWatcher,
  UPDATE_CHECK_INTERVAL_MS,
  UPDATE_CHECK_THROTTLE_MS,
} from "@/application/app-updates/app-update-watcher";
import type { PageLifecycle, ServiceWorkerUpdates } from "@/application/ports/app-updates";

import { createFakeClock } from "../celebrations/fake-clock";

const MINUTE = 60_000;
const SW = "https://muni.test/sw.js";

/** Lets the watcher's build check (a promise) settle. */
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Service worker container and page double: tests fire the browser events by hand. */
function createFakeBrowser({ controlled = true, visible = true } = {}) {
  let controller = controlled;
  let isVisible = visible;
  const controllerListeners = new Set<(scriptURL: string | null) => void>();
  const installedListeners = new Set<(scriptURL: string) => void>();
  const visibilityListeners = new Set<(visible: boolean) => void>();
  const checkForUpdate = vi.fn(async () => {});
  /** By default every new worker comes from another build than the page's. */
  const isBuildOfThisPage = vi.fn(async (_scriptURL: string): Promise<boolean | null> => false);
  const reload = vi.fn();

  const worker: ServiceWorkerUpdates = {
    hasController: () => controller,
    checkForUpdate,
    onControllerChange(listener) {
      controllerListeners.add(listener);
      return () => controllerListeners.delete(listener);
    },
    onUpdateInstalled(listener) {
      installedListeners.add(listener);
      return () => installedListeners.delete(listener);
    },
    isBuildOfThisPage,
  };
  const page: PageLifecycle = {
    isVisible: () => isVisible,
    onVisibilityChange(listener) {
      visibilityListeners.add(listener);
      return () => visibilityListeners.delete(listener);
    },
    reload,
  };

  return {
    worker,
    page,
    checkForUpdate,
    isBuildOfThisPage,
    reload,
    /** A worker (new or first) takes control of the page. */
    takeControl(scriptURL: string | null = SW) {
      controller = true;
      for (const listener of [...controllerListeners]) listener(scriptURL);
    },
    /** A newer worker finished installing beside the active one. */
    installUpdate(scriptURL = SW) {
      for (const listener of [...installedListeners]) listener(scriptURL);
    },
    setVisible(next: boolean) {
      isVisible = next;
      for (const listener of [...visibilityListeners]) listener(next);
    },
    listenerCount: () =>
      controllerListeners.size + installedListeners.size + visibilityListeners.size,
  };
}

function setup(options?: { controlled?: boolean; visible?: boolean }) {
  const time = createFakeClock(1_000_000);
  const browser = createFakeBrowser(options);
  const watcher = createAppUpdateWatcher({
    worker: browser.worker,
    page: browser.page,
    clock: time.clock,
  });
  return { ...time, browser, watcher };
}

describe("app update watcher: detection", () => {
  it("offers the new version when a worker of another build takes over a controlled page", async () => {
    const { browser, watcher } = setup({ controlled: true });
    const listener = vi.fn();
    watcher.subscribe(listener);
    watcher.start();
    expect(watcher.state()).toBe("current");

    browser.takeControl();
    await flush();

    expect(browser.isBuildOfThisPage).toHaveBeenCalledWith(SW);
    expect(watcher.state()).toBe("ready");
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("stays silent when the very first install claims an uncontrolled page", async () => {
    const { browser, watcher } = setup({ controlled: false });
    const listener = vi.fn();
    watcher.subscribe(listener);
    watcher.start();

    browser.takeControl();
    await flush();

    expect(browser.isBuildOfThisPage).not.toHaveBeenCalled();
    expect(watcher.state()).toBe("current");
    expect(listener).not.toHaveBeenCalled();
  });

  it("offers a later version to a page the first install claimed", async () => {
    const { browser, watcher } = setup({ controlled: false });
    watcher.start();
    browser.takeControl();
    await flush();

    browser.takeControl();
    await flush();

    expect(watcher.state()).toBe("ready");
  });

  it("stays silent when the new worker was built from this page's code (cold start after a deploy)", async () => {
    const { browser, watcher } = setup({ controlled: true });
    browser.isBuildOfThisPage.mockResolvedValue(true);
    watcher.start();

    browser.installUpdate();
    browser.takeControl();
    await flush();

    expect(browser.isBuildOfThisPage).toHaveBeenCalledTimes(2);
    expect(watcher.state()).toBe("current");
  });

  it("offers the new version once a newer worker is installed, even if it waits to take over", async () => {
    const { browser, watcher } = setup({ controlled: true });
    watcher.start();

    browser.installUpdate("https://muni.test/sw.js?v=2");
    await flush();

    expect(browser.isBuildOfThisPage).toHaveBeenCalledWith("https://muni.test/sw.js?v=2");
    expect(watcher.state()).toBe("ready");
  });

  it("offers the new version when the build cannot be read", async () => {
    const { browser, watcher } = setup({ controlled: true });
    browser.isBuildOfThisPage.mockResolvedValueOnce(null);
    browser.isBuildOfThisPage.mockRejectedValueOnce(new Error("offline"));
    watcher.start();

    browser.takeControl();
    await flush();
    expect(watcher.state()).toBe("ready");

    const other = setup({ controlled: true });
    other.browser.isBuildOfThisPage.mockRejectedValueOnce(new Error("offline"));
    other.watcher.start();
    other.browser.installUpdate();
    await flush();
    expect(other.watcher.state()).toBe("ready");
  });

  it("ignores a controller change without a controller script", async () => {
    const { browser, watcher } = setup({ controlled: true });
    watcher.start();
    browser.takeControl(null);
    await flush();
    expect(browser.isBuildOfThisPage).not.toHaveBeenCalled();
    expect(watcher.state()).toBe("current");
  });

  it("ignores worker changes before start and after stop", async () => {
    const { browser, watcher } = setup({ controlled: true });
    browser.takeControl();
    browser.installUpdate();
    await flush();
    expect(watcher.state()).toBe("current");

    watcher.start();
    watcher.stop();
    browser.takeControl();
    browser.installUpdate();
    await flush();

    expect(watcher.state()).toBe("current");
    expect(browser.listenerCount()).toBe(0);
  });

  it("keeps a dismissal for the rest of the session, even when another version lands", async () => {
    const { browser, watcher } = setup({ controlled: true });
    watcher.start();
    browser.takeControl();
    await flush();
    const listener = vi.fn();
    watcher.subscribe(listener);

    watcher.dismiss();
    expect(watcher.state()).toBe("dismissed");
    expect(listener).toHaveBeenCalledTimes(1);

    browser.takeControl();
    browser.installUpdate();
    watcher.stop();
    watcher.start();
    browser.takeControl();
    await flush();
    expect(watcher.state()).toBe("dismissed");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(browser.isBuildOfThisPage).toHaveBeenCalledTimes(1);
  });

  it("does not let a late build check undo a dismissal", async () => {
    const { browser, watcher } = setup({ controlled: true });
    let answer: (sameBuild: boolean) => void = () => {};
    browser.isBuildOfThisPage.mockImplementationOnce(
      () => new Promise<boolean>((resolve) => (answer = resolve)),
    );
    watcher.start();
    browser.installUpdate(); // slow check, still pending
    browser.takeControl(); // answers first: another build
    await flush();
    expect(watcher.state()).toBe("ready");

    watcher.dismiss();
    answer(false);
    await flush();

    expect(browser.isBuildOfThisPage).toHaveBeenCalledTimes(2);
    expect(watcher.state()).toBe("dismissed");
  });

  it("dismissing before any update does nothing", () => {
    const { watcher } = setup();
    watcher.start();
    watcher.dismiss();
    expect(watcher.state()).toBe("current");
  });

  it("reloads the page only when asked", async () => {
    const { browser, watcher } = setup({ controlled: true });
    watcher.start();
    browser.takeControl();
    await flush();
    expect(browser.reload).not.toHaveBeenCalled();

    watcher.reload();

    expect(browser.reload).toHaveBeenCalledTimes(1);
  });

  it("stops notifying an unsubscribed listener", async () => {
    const { browser, watcher } = setup({ controlled: true });
    const listener = vi.fn();
    const unsubscribe = watcher.subscribe(listener);
    unsubscribe();
    watcher.start();
    browser.takeControl();
    await flush();
    expect(listener).not.toHaveBeenCalled();
  });
});


describe("app update watcher: update checks", () => {
  it("does not check at start: the browser checks the worker when the page loads", () => {
    const { browser, watcher } = setup();
    watcher.start();
    expect(browser.checkForUpdate).not.toHaveBeenCalled();
  });

  it("checks when the page becomes visible again, at most once per 15 minutes", () => {
    const { browser, watcher, advance } = setup();
    watcher.start();

    browser.setVisible(false);
    advance(UPDATE_CHECK_THROTTLE_MS - MINUTE);
    browser.setVisible(true);
    expect(browser.checkForUpdate).not.toHaveBeenCalled();

    browser.setVisible(false);
    advance(MINUTE);
    browser.setVisible(true);
    expect(browser.checkForUpdate).toHaveBeenCalledTimes(1);

    browser.setVisible(false);
    advance(5 * MINUTE);
    browser.setVisible(true);
    expect(browser.checkForUpdate).toHaveBeenCalledTimes(1);

    browser.setVisible(false);
    advance(UPDATE_CHECK_THROTTLE_MS);
    browser.setVisible(true);
    expect(browser.checkForUpdate).toHaveBeenCalledTimes(2);
  });

  it("ignores the page becoming hidden", () => {
    const { browser, watcher, advance } = setup();
    watcher.start();
    advance(UPDATE_CHECK_THROTTLE_MS * 2);
    browser.setVisible(false);
    expect(browser.checkForUpdate).not.toHaveBeenCalled();
  });

  it("checks every hour while the page stays visible", () => {
    const { browser, watcher, advance } = setup();
    watcher.start();

    advance(UPDATE_CHECK_INTERVAL_MS - 1);
    expect(browser.checkForUpdate).not.toHaveBeenCalled();
    advance(1);
    expect(browser.checkForUpdate).toHaveBeenCalledTimes(1);
    advance(UPDATE_CHECK_INTERVAL_MS * 2);
    expect(browser.checkForUpdate).toHaveBeenCalledTimes(3);
  });

  it("pauses the hourly check while hidden and counts the hour from the last check", () => {
    const { browser, watcher, advance, pendingTimers } = setup();
    watcher.start();

    advance(10 * MINUTE);
    browser.setVisible(false);
    expect(pendingTimers()).toBe(0);
    advance(3 * UPDATE_CHECK_INTERVAL_MS);
    expect(browser.checkForUpdate).not.toHaveBeenCalled();

    browser.setVisible(true);
    expect(browser.checkForUpdate).toHaveBeenCalledTimes(1);
    advance(UPDATE_CHECK_INTERVAL_MS - 1);
    expect(browser.checkForUpdate).toHaveBeenCalledTimes(1);
    advance(1);
    expect(browser.checkForUpdate).toHaveBeenCalledTimes(2);
  });

  it("resumes the hourly rhythm after a throttled return", () => {
    const { browser, watcher, advance } = setup();
    watcher.start();

    advance(10 * MINUTE);
    browser.setVisible(false);
    advance(2 * MINUTE);
    browser.setVisible(true);
    expect(browser.checkForUpdate).not.toHaveBeenCalled();

    advance(48 * MINUTE - 1);
    expect(browser.checkForUpdate).not.toHaveBeenCalled();
    advance(1);
    expect(browser.checkForUpdate).toHaveBeenCalledTimes(1);
  });

  it("starts the hourly timer only once the page is visible", () => {
    const { browser, watcher, advance, pendingTimers } = setup({ visible: false });
    watcher.start();
    expect(pendingTimers()).toBe(0);

    advance(UPDATE_CHECK_THROTTLE_MS);
    browser.setVisible(true);
    expect(browser.checkForUpdate).toHaveBeenCalledTimes(1);
    expect(pendingTimers()).toBe(1);
  });

  it("stops checking once a new version is ready", async () => {
    const { browser, watcher, advance, pendingTimers } = setup({ controlled: true });
    watcher.start();
    browser.takeControl();
    await flush();
    expect(pendingTimers()).toBe(0);

    advance(3 * UPDATE_CHECK_INTERVAL_MS);
    browser.setVisible(false);
    browser.setVisible(true);
    expect(browser.checkForUpdate).not.toHaveBeenCalled();
  });

  it("clears its timer on stop and starts only once", () => {
    const { browser, watcher, advance, pendingTimers } = setup();
    watcher.start();
    watcher.start();
    expect(pendingTimers()).toBe(1);
    expect(browser.listenerCount()).toBe(3);

    watcher.stop();
    watcher.stop();
    expect(pendingTimers()).toBe(0);
    advance(3 * UPDATE_CHECK_INTERVAL_MS);
    expect(browser.checkForUpdate).not.toHaveBeenCalled();
  });

  it("survives a failing update check", async () => {
    const { browser, watcher, advance } = setup();
    browser.checkForUpdate.mockRejectedValueOnce(new Error("offline"));
    watcher.start();

    advance(UPDATE_CHECK_INTERVAL_MS);
    await Promise.resolve();
    advance(UPDATE_CHECK_INTERVAL_MS);

    expect(browser.checkForUpdate).toHaveBeenCalledTimes(2);
  });
});
