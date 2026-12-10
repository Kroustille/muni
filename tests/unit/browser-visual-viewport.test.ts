import { describe, expect, it } from "vitest";

import {
  keyboardViewport,
  trackVisualViewport,
  type VisualViewportLike,
} from "@/adapters/browser/visual-viewport";

/** iPhone 390×844 in standalone mode; the French keyboard takes 336 px. */
const IPHONE = { innerHeight: 844, height: 844, offsetTop: 0, scale: 1 };

describe("keyboardViewport", () => {
  it("measures nothing covered when the keyboard is closed", () => {
    expect(keyboardViewport(IPHONE)).toEqual({ keyboardInset: 0, visibleHeight: 844 });
  });

  it("measures the keyboard covering the bottom of the page", () => {
    expect(keyboardViewport({ ...IPHONE, height: 508 })).toEqual({
      keyboardInset: 336,
      visibleHeight: 508,
    });
  });

  it("subtracts how far iOS panned the visual viewport to reveal a field", () => {
    // Visible band 200…708 of the 844 px page: only its last 136 px sit behind the keyboard.
    expect(keyboardViewport({ ...IPHONE, height: 508, offsetTop: 200 })).toEqual({
      keyboardInset: 136,
      visibleHeight: 508,
    });
  });

  it("rounds to whole pixels and never goes negative", () => {
    expect(keyboardViewport({ ...IPHONE, height: 507.6, offsetTop: 0.2 })).toEqual({
      keyboardInset: 336,
      visibleHeight: 508,
    });
    expect(keyboardViewport({ ...IPHONE, height: 850 })).toEqual({
      keyboardInset: 0,
      visibleHeight: 850,
    });
  });

  it("measures nothing while the page is pinch-zoomed (the visual viewport shrinks too)", () => {
    expect(keyboardViewport({ ...IPHONE, height: 422, offsetTop: 100, scale: 2 })).toBeNull();
  });
});

type Listener = () => void;

function fakeBrowser(metrics: Partial<typeof IPHONE> = {}) {
  const state = { ...IPHONE, ...metrics };
  const listeners = new Map<string, Set<Listener>>();
  const frames = new Map<number, () => void>();
  let nextFrame = 1;
  const viewport: VisualViewportLike = {
    get height() {
      return state.height;
    },
    get offsetTop() {
      return state.offsetTop;
    },
    get scale() {
      return state.scale;
    },
    addEventListener(type, listener) {
      const set = listeners.get(type) ?? new Set<Listener>();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
  };
  const win = {
    get innerHeight() {
      return state.innerHeight;
    },
    visualViewport: viewport as VisualViewportLike | null,
    requestAnimationFrame(callback: () => void) {
      const handle = nextFrame++;
      frames.set(handle, callback);
      return handle;
    },
    cancelAnimationFrame(handle: number) {
      frames.delete(handle);
    },
  };
  const variables = new Map<string, string>();
  const writes: string[] = [];
  const style = {
    setProperty(name: string, value: string) {
      variables.set(name, value);
      writes.push(`${name}=${value}`);
    },
    removeProperty(name: string) {
      variables.delete(name);
      writes.push(`${name} removed`);
    },
  };
  return {
    state,
    win,
    style,
    variables,
    writes,
    frames,
    listenerCount: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
    dispatch(type: "resize" | "scroll") {
      for (const listener of listeners.get(type) ?? []) listener();
    },
    flushFrames() {
      const pending = [...frames.values()];
      frames.clear();
      for (const callback of pending) callback();
    },
  };
}

describe("trackVisualViewport", () => {
  it("writes the variables at once, then follows the keyboard on the next frame", () => {
    const browser = fakeBrowser();
    trackVisualViewport(browser.win, browser.style);
    expect(browser.variables).toEqual(
      new Map([
        ["--keyboard-inset", "0px"],
        ["--vv-height", "844px"],
      ]),
    );

    browser.state.height = 508;
    browser.dispatch("resize");
    expect(browser.variables.get("--keyboard-inset")).toBe("0px");
    browser.flushFrames();
    expect(browser.variables.get("--keyboard-inset")).toBe("336px");
    expect(browser.variables.get("--vv-height")).toBe("508px");
  });

  it("follows the visual viewport panning (scroll events)", () => {
    const browser = fakeBrowser({ height: 508 });
    trackVisualViewport(browser.win, browser.style);
    browser.state.offsetTop = 200;
    browser.dispatch("scroll");
    browser.flushFrames();
    expect(browser.variables.get("--keyboard-inset")).toBe("136px");
  });

  it("measures once per frame however many events arrive", () => {
    const browser = fakeBrowser();
    trackVisualViewport(browser.win, browser.style);
    browser.writes.length = 0;
    browser.state.height = 600;
    browser.dispatch("resize");
    browser.dispatch("scroll");
    browser.dispatch("resize");
    expect(browser.frames.size).toBe(1);
    browser.state.height = 508;
    browser.flushFrames();
    expect(browser.writes).toEqual(["--keyboard-inset=336px", "--vv-height=508px"]);
  });

  it("does not rewrite unchanged values", () => {
    const browser = fakeBrowser();
    trackVisualViewport(browser.win, browser.style);
    browser.writes.length = 0;
    browser.dispatch("resize");
    browser.flushFrames();
    expect(browser.writes).toEqual([]);
  });

  it("falls back to the stylesheet defaults while pinch-zoomed", () => {
    const browser = fakeBrowser({ height: 508 });
    trackVisualViewport(browser.win, browser.style);
    browser.state.scale = 2;
    browser.dispatch("resize");
    browser.flushFrames();
    expect(browser.variables.size).toBe(0);
  });

  it("stops listening, cancels the pending frame and clears the variables", () => {
    const browser = fakeBrowser();
    const stop = trackVisualViewport(browser.win, browser.style);
    browser.dispatch("resize");
    expect(browser.listenerCount()).toBe(2);
    stop();
    expect(browser.listenerCount()).toBe(0);
    expect(browser.frames.size).toBe(0);
    expect(browser.variables.size).toBe(0);
  });

  it("does nothing without the visualViewport API", () => {
    const browser = fakeBrowser();
    browser.win.visualViewport = null;
    const stop = trackVisualViewport(browser.win, browser.style);
    expect(browser.writes).toEqual([]);
    stop();
    expect(browser.writes).toEqual([]);
  });
});
