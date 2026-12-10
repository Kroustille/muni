/**
 * On-screen keyboard tracking. iOS (and Chrome on Android by default) lays the keyboard over the
 * page: the layout viewport, `100dvh` and every `position: fixed` element keep their size, only
 * `window.visualViewport` shrinks. This adapter turns the visual viewport into two CSS variables
 * on :root, read by the stylesheet (globals.css) to keep sheets above the keyboard:
 *   --keyboard-inset  how much of the bottom of the page the keyboard covers
 *   --vv-height       the height still visible
 */

export const KEYBOARD_INSET_VARIABLE = "--keyboard-inset";
export const VISIBLE_HEIGHT_VARIABLE = "--vv-height";

/** What the measure reads: `window.innerHeight` and `window.visualViewport`, in CSS px. */
export type ViewportMetrics = {
  innerHeight: number;
  height: number;
  offsetTop: number;
  scale: number;
};

export type KeyboardViewport = { keyboardInset: number; visibleHeight: number };

/**
 * The bottom of the page hidden by the keyboard, and the visible height. When iOS pans the
 * visual viewport to reveal a field (`offsetTop`), only what is left below the visible band is
 * covered. Null while the page is pinch-zoomed: zoom shrinks the visual viewport too.
 */
export function keyboardViewport(metrics: ViewportMetrics): KeyboardViewport | null {
  if (Math.abs(metrics.scale - 1) > 0.01) return null;
  return {
    keyboardInset: Math.max(
      0,
      Math.round(metrics.innerHeight - metrics.height - metrics.offsetTop),
    ),
    visibleHeight: Math.round(metrics.height),
  };
}

export type VisualViewportLike = {
  readonly height: number;
  readonly offsetTop: number;
  readonly scale: number;
  addEventListener(type: "resize" | "scroll", listener: () => void): void;
  removeEventListener(type: "resize" | "scroll", listener: () => void): void;
};

export type VisualViewportWindow = {
  readonly innerHeight: number;
  readonly visualViewport?: VisualViewportLike | null;
  requestAnimationFrame(callback: () => void): number;
  cancelAnimationFrame(handle: number): void;
};

export type CssVariableTarget = {
  setProperty(name: string, value: string): void;
  removeProperty(name: string): void;
};

/**
 * Writes the variables now, then again on the next animation frame after each visual-viewport
 * `resize` or `scroll` (at most once a frame, only when a value changed). Returns the stop
 * function, which also clears the variables (the stylesheet defaults take over). A no-op where
 * the visualViewport API is missing.
 */
export function trackVisualViewport(
  win: VisualViewportWindow,
  target: CssVariableTarget,
): () => void {
  const viewport = win.visualViewport;
  if (!viewport) return () => {};

  let frame: number | null = null;
  let written: string | null = null;

  const clear = () => {
    target.removeProperty(KEYBOARD_INSET_VARIABLE);
    target.removeProperty(VISIBLE_HEIGHT_VARIABLE);
  };

  const write = () => {
    frame = null;
    const measured = keyboardViewport({
      innerHeight: win.innerHeight,
      height: viewport.height,
      offsetTop: viewport.offsetTop,
      scale: viewport.scale,
    });
    const key = measured ? `${measured.keyboardInset}/${measured.visibleHeight}` : "";
    if (key === written) return;
    written = key;
    if (measured === null) {
      clear();
      return;
    }
    target.setProperty(KEYBOARD_INSET_VARIABLE, `${measured.keyboardInset}px`);
    target.setProperty(VISIBLE_HEIGHT_VARIABLE, `${measured.visibleHeight}px`);
  };

  const schedule = () => {
    if (frame === null) frame = win.requestAnimationFrame(write);
  };

  viewport.addEventListener("resize", schedule);
  viewport.addEventListener("scroll", schedule);
  write();

  return () => {
    viewport.removeEventListener("resize", schedule);
    viewport.removeEventListener("scroll", schedule);
    if (frame !== null) win.cancelAnimationFrame(frame);
    frame = null;
    clear();
  };
}
