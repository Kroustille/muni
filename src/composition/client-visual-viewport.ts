import { trackVisualViewport } from "../adapters/browser/visual-viewport";

/**
 * Keeps `--keyboard-inset` and `--vv-height` on :root in step with the on-screen keyboard, so
 * sheets stay above it. Returns the stop function; a no-op during server rendering.
 */
export function startVisualViewportTracking(): () => void {
  if (typeof window === "undefined") return () => {};
  return trackVisualViewport(window, document.documentElement.style);
}
